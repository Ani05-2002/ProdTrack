const db = require("../config/db");

const {
  sendLoginOtpEmail,
} = require("./mailer");

const {
  getAppSetting,
} = require("./appSettings");

const {
  getOtpConfig,
  generateOtp,
  generateChallengeId,
  createOtpDigest,
  createCredentialDigest,
  digestMatches,
  maskEmail,
} = require("./loginOtp");

// ============================================================
// OTP ERROR HANDLER
// ============================================================

const otpError = (httpStatus, message) => {
  const error = new Error(message);
  error.httpStatus = httpStatus;
  return error;
};

// ============================================================
// LOCK AND VALIDATE CURRENT INDEXER
// ============================================================

const withIndexer = async (userId, callback) => {
  const globalAuthMethod = await getAppSetting(
    "auth_method",
    "both"
  );

  if (!["password", "both"].includes(globalAuthMethod)) {
    throw otpError(403, "Password login is disabled.");
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [users] = await connection.query(
      `
      SELECT
        u.user_id,
        u.emp_code,
        u.full_name,
        u.username,
        u.email,
        u.password_hash,
        u.status,
        u.auth_method,
        u.deleted_at,
        u.designation,
        d.name AS department,
        r.code AS role_code,
        r.name AS role_name
      FROM users u
      JOIN role r
        ON r.role_id = u.role_id
      LEFT JOIN department d
        ON d.department_id = u.department_id
      WHERE u.user_id = ?
      FOR UPDATE
      `,
      [userId]
    );

    const user = users[0];

    if (
      !user ||
      user.deleted_at ||
      user.status !== "active" ||
      String(user.role_code).toLowerCase() !== "indexer"
    ) {
      throw otpError(
        403,
        "This account is not eligible for OTP login."
      );
    }

    if (
      !["password", "both"].includes(user.auth_method) ||
      !user.password_hash
    ) {
      throw otpError(
        403,
        "Password login is disabled for this account."
      );
    }

    if (!String(user.email || "").trim()) {
      throw otpError(
        403,
        "Email address not registered. Please contact your administrator."
      );
    }

    const result = await callback(connection, user);

    await connection.commit();

    return result;

  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      console.error("[OTP] Transaction rollback failed.");
    }

    throw error;

  } finally {
    connection.release();
  }
};

// ============================================================
// GET EXISTING OTP CHALLENGE
// ============================================================

const getChallenge = async (connection, userId) => {
  const [rows] = await connection.query(
    `
    SELECT
      *,
      expires_at > UTC_TIMESTAMP(3) AS otp_valid,

      challenge_expires_at > UTC_TIMESTAMP(3)
        AS challenge_valid,

      TIMESTAMPDIFF(
        SECOND,
        last_send_requested_at,
        UTC_TIMESTAMP(3)
      ) AS elapsed_seconds,

      GREATEST(
        0,
        TIMESTAMPDIFF(
          SECOND,
          UTC_TIMESTAMP(3),
          expires_at
        )
      ) AS expires_in_seconds,

      TIMESTAMPDIFF(
        SECOND,
        UTC_TIMESTAMP(3),
        challenge_expires_at
      ) AS challenge_remaining_seconds

    FROM login_otp
    WHERE user_id = ?
    `,
    [userId]
  );

  return rows[0] || null;
};

// ============================================================
// PREPARE SAFE FRONTEND RESPONSE
// ============================================================

const challengeResponse = (row, email) => {
  const config = getOtpConfig();

  return {
    otpRequired: true,

    challengeId: row.challenge_id,

    maskedEmail: maskEmail(email),

    otpSent: Boolean(row.sent_at),

    expiresInSeconds: Number(
      row.expires_in_seconds
    ),

    resendAfterSeconds: Math.max(
      0,
      config.resendCooldownSeconds -
        Number(row.elapsed_seconds)
    ),

    attemptsRemaining: Math.max(
      0,
      config.maxAttempts -
        Number(row.failed_attempts)
    ),

    resendsRemaining: Math.max(
      0,
      config.maxResends -
        Number(row.resend_count)
    ),
  };
};

// ============================================================
// SEND RESERVED OTP
// ============================================================

const sendReservedOtp = async ({
  user,
  challengeId,
  otp,
  otpDigest,
}) => {

  const config = getOtpConfig();

  try {
    const result = await sendLoginOtpEmail({
      name: user.full_name,
      email: user.email,
      otp,
      expiryMinutes: config.expiryMinutes,
    });

    if (!result.accepted?.length) {
      throw new Error("SMTP did not accept OTP email");
    }

  } catch (error) {
    console.error(
      "[OTP] Email sending failed.",
      error.code || ""
    );

    throw otpError(
      503,
      "Unable to send verification code. Please try again."
    );
  }

  const [result] = await db.query(
    `
    UPDATE login_otp
    SET sent_at = UTC_TIMESTAMP(3)
    WHERE user_id = ?
      AND challenge_id = ?
      AND otp_digest = ?
      AND consumed_at IS NULL
      AND expires_at > UTC_TIMESTAMP(3)
    `,
    [
      user.user_id,
      challengeId,
      otpDigest,
    ]
  );

  if (!result.affectedRows) {
    throw otpError(
      409,
      "Verification code is no longer valid. Please log in again."
    );
  }

  console.log("[OTP] Verification email accepted.");

  const row = await getChallenge(db, user.user_id);

  if (!row || row.challenge_id !== challengeId) {
    throw otpError(
      409,
      "Login challenge has changed. Please log in again."
    );
  }

  return challengeResponse(row, user.email);
};

// ============================================================
// START INDEXER LOGIN OTP
// ============================================================

const startLoginOtp = async (authenticatedUser) => {
  const config = getOtpConfig();

  const reservation = await withIndexer(
    authenticatedUser.user_id,

    async (connection, user) => {

      const credentialDigest =
        createCredentialDigest(user);

      // Prevent account changes between password validation
      // and OTP generation.

      if (
        !digestMatches(
          credentialDigest,
          createCredentialDigest(authenticatedUser)
        )
      ) {
        throw otpError(
          409,
          "Account details have changed. Please log in again."
        );
      }

      const existing = await getChallenge(
        connection,
        user.user_id
      );

      // Reuse an unfinished challenge rather than allowing
      // repeated password submissions to reset attempt limits.

      if (
        existing &&
        !existing.consumed_at &&
        existing.challenge_valid &&
        digestMatches(
          existing.credential_digest,
          credentialDigest
        )
      ) {
        if (
          existing.failed_attempts >= config.maxAttempts
        ) {
          throw otpError(
            429,
            "Too many incorrect attempts. Please try again after the login challenge expires."
          );
        }

        return {
          existingResponse: challengeResponse(
            existing,
            user.email
          ),
        };
      }

      // Enforce an account-level sending cooldown.

      if (
        existing &&
        existing.elapsed_seconds <
          config.resendCooldownSeconds
      ) {
        throw otpError(
          429,
          "Please wait before requesting another verification code."
        );
      }

      const challengeId = generateChallengeId();
      const otp = generateOtp();

      const otpDigest = createOtpDigest({
        userId: user.user_id,
        challengeId,
        otp,
      });

      // Only one challenge per employee.

      await connection.query(
        `
        DELETE FROM login_otp
        WHERE user_id = ?
        `,
        [user.user_id]
      );

      await connection.query(
        `
        INSERT INTO login_otp (
          user_id,
          challenge_id,
          otp_digest,
          credential_digest,
          failed_attempts,
          resend_count,
          created_at,
          expires_at,
          challenge_expires_at,
          last_send_requested_at
        )
        VALUES (
          ?, ?, ?, ?,
          0, 0,
          UTC_TIMESTAMP(3),
          TIMESTAMPADD(
            MINUTE, ?, UTC_TIMESTAMP(3)
          ),
          TIMESTAMPADD(
            MINUTE, ?, UTC_TIMESTAMP(3)
          ),
          UTC_TIMESTAMP(3)
        )
        `,
        [
          user.user_id,
          challengeId,
          otpDigest,
          credentialDigest,
          config.expiryMinutes,
          config.challengeMinutes,
        ]
      );

      return {
        user,
        challengeId,
        otp,
        otpDigest,
      };
    }
  );

  if (reservation.existingResponse) {
    return reservation.existingResponse;
  }

  // Send email after committing the database transaction.

  return sendReservedOtp(reservation);
};

// ============================================================
// FIND USER BY CHALLENGE ID
// ============================================================

const getChallengeUserId = async (challengeId) => {

  if (
    typeof challengeId !== "string" ||
    !/^[a-f0-9]{64}$/.test(challengeId)
  ) {
    throw otpError(400, "Invalid login challenge.");
  }

  const [rows] = await db.query(
    `
    SELECT user_id
    FROM login_otp
    WHERE challenge_id = ?
    LIMIT 1
    `,
    [challengeId]
  );

  if (!rows.length) {
    throw otpError(
      400,
      "Invalid or expired login challenge."
    );
  }

  return rows[0].user_id;
};

// ============================================================
// VALIDATE EXISTING CHALLENGE
// ============================================================

const validateChallenge = (
  row,
  user,
  challengeId
) => {

  const config = getOtpConfig();

  if (
    !row ||
    row.challenge_id !== challengeId ||
    row.consumed_at ||
    !row.challenge_valid
  ) {
    throw otpError(
      400,
      "Login challenge expired or already used. Please log in again."
    );
  }

  if (
    !digestMatches(
      row.credential_digest,
      createCredentialDigest(user)
    )
  ) {
    throw otpError(
      409,
      "Account details have changed. Please log in again."
    );
  }

  if (
    row.failed_attempts >= config.maxAttempts
  ) {
    throw otpError(
      429,
      "Maximum OTP attempts exceeded. Please try again after the challenge expires."
    );
  }
};

// ============================================================
// VERIFY LOGIN OTP
// ============================================================

const verifyLoginOtp = async ({
  challengeId,
  otp,
}) => {

  if (
    typeof otp !== "string" ||
    !/^\d{6}$/.test(otp)
  ) {
    throw otpError(
      400,
      "Please enter a valid six-digit OTP."
    );
  }

  const config = getOtpConfig();

  const userId = await getChallengeUserId(
    challengeId
  );

  const result = await withIndexer(
    userId,

    async (connection, user) => {

      const row = await getChallenge(
        connection,
        userId
      );

      validateChallenge(
        row,
        user,
        challengeId
      );

      if (!row.sent_at || !row.otp_valid) {
        throw otpError(
          400,
          "OTP is expired or unavailable. Please request a new code."
        );
      }

      const suppliedDigest = createOtpDigest({
        userId,
        challengeId,
        otp,
      });

      if (
        !digestMatches(
          row.otp_digest,
          suppliedDigest
        )
      ) {
        await connection.query(
          `
          UPDATE login_otp
          SET failed_attempts = failed_attempts + 1
          WHERE user_id = ?
            AND challenge_id = ?
          `,
          [userId, challengeId]
        );

        const attemptsRemaining = Math.max(
          0,
          config.maxAttempts -
            Number(row.failed_attempts) - 1
        );

        // Return instead of throwing here so that
        // the incorrect attempt is committed.

        return {
          invalidOtp: true,
          attemptsRemaining,
        };
      }

      // Consume the OTP before allowing login.

      const [updateResult] = await connection.query(
        `
        UPDATE login_otp
        SET consumed_at = UTC_TIMESTAMP(3)
        WHERE user_id = ?
          AND challenge_id = ?
          AND consumed_at IS NULL
          AND expires_at > UTC_TIMESTAMP(3)
          AND challenge_expires_at > UTC_TIMESTAMP(3)
          AND sent_at IS NOT NULL
        `,
        [userId, challengeId]
      );

      if (!updateResult.affectedRows) {
        throw otpError(
          400,
          "OTP is no longer valid."
        );
      }

      return { user };
    }
  );

  if (result.invalidOtp) {
    throw otpError(
      result.attemptsRemaining === 0 ? 429 : 400,

      result.attemptsRemaining === 0
        ? "Maximum OTP attempts exceeded."
        : `Incorrect OTP. ${result.attemptsRemaining} attempts remaining.`
    );
  }

  console.log("[OTP] Login verification successful.");

  // Internal server-side user record.
  // Do not send this entire object to the frontend.

  return result.user;
};

// ============================================================
// RESEND LOGIN OTP
// ============================================================

const resendLoginOtp = async ({
  challengeId,
}) => {

  const config = getOtpConfig();

  const userId = await getChallengeUserId(
    challengeId
  );

  const reservation = await withIndexer(
    userId,

    async (connection, user) => {

      const row = await getChallenge(
        connection,
        userId
      );

      validateChallenge(
        row,
        user,
        challengeId
      );

      if (
        row.resend_count >= config.maxResends
      ) {
        throw otpError(
          429,
          "Maximum OTP resend limit reached."
        );
      }

      if (
        row.elapsed_seconds <
        config.resendCooldownSeconds
      ) {
        const remaining =
          config.resendCooldownSeconds -
          Number(row.elapsed_seconds);

        throw otpError(
          429,
          `Please wait ${remaining} seconds before resending OTP.`
        );
      }

      if (
        row.challenge_remaining_seconds <
        config.expiryMinutes * 60 + 1
      ) {
        throw otpError(
          400,
          "Login challenge is about to expire. Please log in again after it expires."
        );
      }

      let otp;
      let otpDigest;

      // Ensure the new code differs from the previous code.

      do {
        otp = generateOtp();

        otpDigest = createOtpDigest({
          userId,
          challengeId,
          otp,
        });

      } while (
        digestMatches(
          row.otp_digest,
          otpDigest
        )
      );

      // Replace the previous OTP without resetting
      // the incorrect-attempt counter.

      await connection.query(
        `
        UPDATE login_otp
        SET
          otp_digest = ?,

          resend_count = resend_count + 1,

          expires_at = LEAST(
            TIMESTAMPADD(
              MINUTE, ?, UTC_TIMESTAMP(3)
            ),
            challenge_expires_at
          ),

          last_send_requested_at =
            UTC_TIMESTAMP(3),

          sent_at = NULL

        WHERE user_id = ?
          AND challenge_id = ?
        `,
        [
          otpDigest,
          config.expiryMinutes,
          userId,
          challengeId,
        ]
      );

      return {
        user,
        challengeId,
        otp,
        otpDigest,
      };
    }
  );

  return sendReservedOtp(reservation);
};

// ============================================================
// EXPORT FUNCTIONS
// ============================================================

module.exports = {
  startLoginOtp,
  verifyLoginOtp,
  resendLoginOtp,
};