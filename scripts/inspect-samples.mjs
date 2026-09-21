import fs from "node:fs";
import path from "node:path";
import XLSX from "xlsx";
import "dotenv/config";

for (const name of fs
  .readdirSync(process.env.SAMPLE_DIR)
  .filter((n) => /\.xls$/i.test(n))) {
  const book = XLSX.read(
    fs.readFileSync(path.join(process.env.SAMPLE_DIR, name)),
    { cellStyles: true },
  );
  console.log("\nFILE", name);
  for (const sheetName of book.SheetNames) {
    const sheet = book.Sheets[sheetName];
    console.log("SHEET", sheetName, sheet["!ref"]);
    for (const [address, cell] of Object.entries(sheet)) {
      if (!address.startsWith("!") && cell.v !== undefined && cell.v !== "")
        console.log(address, JSON.stringify(cell.v));
    }
  }
}
