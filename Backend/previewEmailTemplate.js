const fs = require("fs");
const path = require("path");

const templatePath = path.join(
  __dirname,
  "templates/passwordChanged.html"
);

let html = fs.readFileSync(templatePath, "utf8");

const sampleData = {
  "{{name}}": "Rahul Sharma",
  "{{username}}": "rahul.sharma",
  "{{email}}": "rahul@example.com",
  "{{newPassword}}": "Example@123",
  "{{passwordSource}}": "New User",
  "{{formattedDate}}": new Date().toLocaleString(
    "en-IN",
    {
      timeZone: "Asia/Kolkata",
      dateStyle: "long",
      timeStyle: "short",
    }
  ),
};

for (const [placeholder, value] of Object.entries(sampleData)) {
  html = html.replaceAll(placeholder, () => value);
}

const outputPath = path.join(
  __dirname,
  "emailPreview.html"
);

fs.writeFileSync(outputPath, html, "utf8");

console.log("Email preview generated successfully!");
console.log(outputPath);