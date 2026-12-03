const { rateLimit } = require("express-rate-limit");

// Limit public form viewing requests.
const recruitmentFormLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

// Limit candidate form submissions.
const recruitmentSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,

  message: {
    success: false,
    message: "Too many submissions. Please try again later.",
  },
});

module.exports = {
  recruitmentFormLimiter,
  recruitmentSubmitLimiter,
};