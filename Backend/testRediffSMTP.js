const nodemailer = require("nodemailer");
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, ".env.rediff"),
    override: true,
});

async function testSMTP() {
    try {
        if (!process.env.SMTP_PASS) {
            console.log("SMTP password is not configured.");
            return;
        }

        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT),
            secure: process.env.SMTP_SECURE === "true",
            requireTLS: true,

            name: "api.prod.kavyaconsultancy.com",

            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });

        console.log("Connecting to Rediffmail Pro...");

        await transporter.verify();

        console.log("SMTP authentication successful!");

        const result = await transporter.sendMail({
            from: process.env.MAIL_FROM,
            to: process.env.SMTP_USER,
            subject: "ProdTrack - SMTP Test Email",
            text: "Rediffmail Pro SMTP integration is working successfully.",
        });

        console.log("Test email sent successfully!");
        console.log("Message ID:", result.messageId);
    } catch (error) {
        console.error("SMTP test failed:");
        console.error("Error Code:", error.code);
        console.error("Error Message:", error.message);
        process.exitCode = 1;
    }
}

testSMTP();