import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { extractFile } from "./fileExtract.js";

function simplePdf(text) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

describe("source file extraction", () => {
  it("normalizes readable plain text and reports honest counts", async () => {
    const result = await extractFile(new File(["First line  \r\n\r\n\r\nSecond line"], "notes.txt", { type: "text/plain" }));
    expect(result.text).toBe("First line\n\n\nSecond line");
    expect(result.words).toBe(4);
    expect(result.characters).toBe(result.text.length);
  });

  it("formats valid JSON so the preview matches the Gemini input", async () => {
    const result = await extractFile(new File(['{"topic":"Evidence","weeks":[1,2]}'], "course.json"));
    expect(result.text).toContain('\n  "topic": "Evidence"');
    expect(result.text).toContain("\n    1,");
  });

  it("rejects invalid JSON with a useful message", async () => {
    await expect(extractFile(new File(["{not-json}"], "broken.json"))).rejects.toThrow("not valid JSON");
  });

  it("extracts readable text from a Word document", async () => {
    const fixture = await readFile("node_modules/mammoth/test/test-data/single-paragraph.docx");
    const result = await extractFile(new File([fixture], "lesson.docx"));
    expect(result.text).toBe("Walking on imported air");
    expect(result.detail).toBe("Word document");
  });

  it("extracts readable text with page markers from a PDF", async () => {
    const result = await extractFile(new File([simplePdf("Evidence hearsay exceptions")], "lesson.pdf"));
    expect(result.text).toContain("[Page 1]");
    expect(result.text).toContain("Evidence hearsay exceptions");
    expect(result.detail).toBe("1 page");
  });
});
