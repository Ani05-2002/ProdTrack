
const db = require("../config/db");

// Create a global announcement for all Indexers.
const createAnnouncement = async (req, res) => {
  try {
    const title = String(req.body?.title ?? "").trim();
    const body = String(req.body?.body ?? "").trim();

    const userId = req.user.id;

    if (!title || !body) {
      return res.status(400).json({
        success: false,
        message: "Title and message are required.",
      });
    }

    if (title.length > 160 || body.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Announcement exceeds the character limit.",
      });
    }

    const [result] = await db.query(
      `
      INSERT INTO announcement (
        project_id,
        title,
        body,
        posted_by,
        effective_date,
        created_at
      )
      VALUES (
        NULL,
        ?,
        ?,
        ?,
        CURDATE(),
        NOW()
      )
      `,
      [title, body, userId]
    );

    return res.status(201).json({
      success: true,
      message: "Announcement published successfully.",
      announcementId: result.insertId,
    });

  } catch (error) {
    console.error("Create Announcement Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to publish announcement.",
    });
  }
};

module.exports = {
  createAnnouncement,
};
