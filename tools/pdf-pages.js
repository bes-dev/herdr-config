// Pages of a PDF as PNG files, with what macOS has: PDFKit, through JavaScript for Automation.
//
//   osascript -l JavaScript tools/pdf-pages.js <pdf> <out dir> <first page, from 1> <how many> <px wide>
//
// Writes <out dir>/p-0001.png, ... and prints how many pages the document has.
ObjC.import("AppKit");
ObjC.import("PDFKit");

function run([file, dir, first, count, width]) {
  const pdf = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file));
  if (pdf.isNil()) throw new Error(`${file}: not a PDF that can be read`);
  const pages = Number(pdf.pageCount);
  for (let n = Number(first); n < Number(first) + Number(count) && n <= pages; n++) {
    const page = pdf.pageAtIndex(n - 1), box = page.boundsForBox($.kPDFDisplayBoxCropBox).size;
    const size = $.NSMakeSize(Number(width), Math.round(Number(width) * box.height / box.width));
    const png = $.NSBitmapImageRep.imageRepWithData(page.thumbnailOfSizeForBox(size, $.kPDFDisplayBoxCropBox).TIFFRepresentation)
      .representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
    png.writeToFileAtomically(`${dir}/p-${String(n).padStart(4, "0")}.png`, true);
  }
  return String(pages);
}
