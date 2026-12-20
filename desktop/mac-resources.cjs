// Electron requests a sandbox extension for each helper's Resources folder.
const fs = require("node:fs/promises");
const path = require("node:path");
module.exports = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== "darwin") return;
  const name = packager.appInfo.productFilename;
  const contents = path.join(appOutDir, name + ".app", "Contents");
  const { execFileSync } = require("node:child_process");
  for (const field of ["CFBundleDisplayName"]) {
    execFileSync("/usr/bin/plutil", ["-replace", field, "-string", "한다련 캠프", path.join(contents, "Info.plist")]);
  }
  for (const lang of ["ko", "en"]) {
    const dir = path.join(contents, "Resources", lang + ".lproj");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "InfoPlist.strings"), '"CFBundleDisplayName" = "한다련 캠프";\n\n');
  }
  const frameworks = path.join(appOutDir, name + ".app", "Contents", "Frameworks");
  for (const helper of await fs.readdir(frameworks)) {
    if (!helper.startsWith(name + " Helper") || !helper.endsWith(".app")) continue;
    const folder = path.join(frameworks, helper, "Contents", "Resources", "ko.lproj");
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, "InfoPlist.strings"), '"CFBundleDisplayName" = "한다련 캠프 도우미";\n', {flag:"wx"});
  }
};
