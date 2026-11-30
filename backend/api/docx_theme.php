<?php
/**
 * docx_theme.php — the ONE shared look for the three printed documents (Quotation, Proforma Invoice, Purchase Order).
 *
 *   erp_docx_add_watermark()   the faded Rajyog logo behind every page (a real Word picture watermark, so it can be
 *                              removed or restyled from Word's Design > Watermark). Works on any finished .docx.
 *   erp_docx_apply_theme()     restyles a template-filled document (PI / PO) to match the quotation: Cambria text,
 *                              the company name in Revue, navy accents, light grey lines, NO table background fills
 *                              (so the watermark shows through every table), a larger logo, plus the watermark.
 *
 * The quotation itself is drawn in quotation_layout.php with the same colours and fonts and gets the watermark from here.
 */

const ERP_THEME_NAVY = '172C4D';
const ERP_THEME_NAVY_DARK = '112139';
const ERP_THEME_LINE = 'CBD5E1';
const ERP_THEME_FONT = 'Cambria';
const ERP_THEME_NAME_FONT = 'Revue';

/** Adds the logo watermark behind all pages of a finished .docx. Safe to call once per file. */
function erp_docx_add_watermark(string $docxPath, ?string $imagePath = null): void
{
    $imagePath = $imagePath ?? __DIR__ . '/../templates/rajyog_watermark.jpg';
    if (!is_file($imagePath)) return;

    $zip = new \ZipArchive();
    if ($zip->open($docxPath) !== true) return;
    $doc = $zip->getFromName('word/document.xml');
    $rels = $zip->getFromName('word/_rels/document.xml.rels');
    $types = $zip->getFromName('[Content_Types].xml');
    if ($doc === false || $rels === false || $types === false || strpos($doc, 'erpWatermark') !== false) { $zip->close(); return; }

    // already has a default header? leave it alone rather than break it
    if (preg_match('/<w:headerReference[^>]*w:type="default"/', $doc)) { $zip->close(); return; }

    $ext = strtolower(pathinfo($imagePath, PATHINFO_EXTENSION));
    $mime = $ext === 'png' ? 'image/png' : 'image/jpeg';
    $media = 'media/erp_watermark.' . ($ext === 'png' ? 'png' : 'jpg');

    // size: ~17.8 x 19.8 cm, centred on the page, like the Word watermark in the approved sample
    $header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
        . ' xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word">'
        . '<w:p><w:pPr><w:pStyle w:val="Header"/><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:noProof/></w:rPr><w:pict>'
        . '<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f">'
        . '<v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/>'
        . '<v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/>'
        . '<v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas>'
        . '<v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>'
        . '<v:shape id="WordPictureWatermarkErp" o:spid="_x0000_s2049" type="#_x0000_t75" alt="erpWatermark" '
        . 'style="position:absolute;margin-left:0;margin-top:0;width:504.4pt;height:559.95pt;z-index:-251657216;'
        . 'mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f">'
        . '<v:imagedata r:id="rId1" o:title="Logo" gain="19661f" blacklevel="22938f"/></v:shape></w:pict></w:r></w:p></w:hdr>';
    $headerRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' . $media . '"/></Relationships>';

    // [Content_Types]
    if (stripos($types, 'Extension="' . ($ext === 'png' ? 'png' : 'jpg') . '"') === false) {
        $types = str_replace('<Default ', '<Default Extension="' . ($ext === 'png' ? 'png' : 'jpg') . '" ContentType="' . $mime . '"/><Default ', $types);
    }
    $types = str_replace('</Types>', '<Override PartName="/word/header_erp_wm.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>', $types);
    // document relationships + every section points at the header (headerReference must be the first child of sectPr)
    $rels = str_replace('</Relationships>', '<Relationship Id="rIdErpWm1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header_erp_wm.xml"/></Relationships>', $rels);
    $doc = preg_replace('/(<w:sectPr\b[^>]*>)/', '$1<w:headerReference w:type="default" r:id="rIdErpWm1"/>', $doc);
    if (strpos($doc, 'xmlns:r=') === false) $doc = preg_replace('/<w:document\b/', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', $doc, 1);

    $zip->addFromString('word/document.xml', $doc);
    $zip->addFromString('word/_rels/document.xml.rels', $rels);
    $zip->addFromString('[Content_Types].xml', $types);
    $zip->addFromString('word/header_erp_wm.xml', $header);
    $zip->addFromString('word/_rels/header_erp_wm.xml.rels', $headerRels);
    $zip->addFile($imagePath, 'word/' . $media);
    $zip->close();
}

/** Heavier fills are kept (navy header rows); light ones (white, greys, the old cyan) are removed so tables are see-through. */
function erp_theme_is_dark_fill(string $hex): bool
{
    if (!preg_match('/^[0-9A-Fa-f]{6}$/', $hex)) return false;
    $r = hexdec(substr($hex, 0, 2)); $g = hexdec(substr($hex, 2, 2)); $b = hexdec(substr($hex, 4, 2));
    return (0.299 * $r + 0.587 * $g + 0.114 * $b) < 110;
}

/** Restyles a filled PI / PO document so it shares the quotation's look. $kind is 'pi' or 'po' (only used for the table heading row). */
function erp_docx_apply_theme(string $docxPath, string $kind): void
{
    $zip = new \ZipArchive();
    if ($zip->open($docxPath) !== true) return;
    $doc = $zip->getFromName('word/document.xml');
    $styles = $zip->getFromName('word/styles.xml');
    if ($doc === false) { $zip->close(); return; }

    // 1. Fonts: everything Cambria, except the company name which keeps Revue.
    $doc = preg_replace_callback('/<w:rFonts\b[^>]*\/>/', function ($m) {
        return strpos($m[0], 'Revue') !== false ? $m[0] : '<w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Cambria"/>';
    }, $doc);
    if ($styles !== false) {
        $styles = preg_replace_callback('/<w:rFonts\b[^>]*\/>/', fn($m) => strpos($m[0], 'Revue') !== false ? $m[0] : '<w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Cambria"/>', $styles);
        $zip->addFromString('word/styles.xml', $styles);
    }
    // runs that had no explicit font inherit the document default (theme font) -> give the whole body Cambria
    $doc = preg_replace('/<w:rPr>(?!(?:(?!<\/w:rPr>).)*<w:rFonts)/s', '<w:rPr><w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Cambria"/>', $doc);

    // 2. Company name: Revue, navy (was red) — same as the quotation letterhead
    $doc = preg_replace('/(<w:rFonts[^>]*Revue[^>]*\/>\s*)<w:color w:val="[0-9A-Fa-f]{6}"\/>/', '$1<w:color w:val="' . ERP_THEME_NAVY_DARK . '"/><w:b/>', $doc);

    // 3. Lines: light slate instead of black
    $doc = preg_replace('/(<w:(?:top|left|bottom|right|insideH|insideV)\b[^>]*w:color=")(?:000000|auto)(")/', '${1}' . ERP_THEME_LINE . '$2', $doc);

    // 4. Backgrounds: remove every light fill so the watermark shows through the tables
    $doc = preg_replace_callback('/<w:shd\b[^>]*\/>/', function ($m) {
        if (preg_match('/w:fill="([0-9A-Fa-f]{6})"/', $m[0], $f) && erp_theme_is_dark_fill($f[1])) return $m[0];
        return '';
    }, $doc);

    // 5. Column-heading row (Sr.No. | Description of Good | Qty. ...) gets the navy header like the quotation tables
    $doc = erp_theme_navy_heading_row($doc);

    // 6. Title ("PROFORMA INVOICE" / "PURCHASE ORDER"): navy and bold
    foreach (['PROFORMA INVOICE', 'PURCHASE ORDER'] as $title) {
        $doc = preg_replace('/(<w:r\b[^>]*>)(<w:rPr>(?:(?!<\/w:rPr>).)*?)(<\/w:rPr>)(<w:t[^>]*>' . preg_quote($title, '/') . '<\/w:t>)/s',
            '$1$2<w:b/><w:color w:val="' . ERP_THEME_NAVY_DARK . '"/>$3$4', $doc, 1);
    }

    // 7. Bigger logo (+25 %) so the letterhead matches the quotation's larger logo
    $doc = preg_replace_callback('/(<wp:inline\b[^>]*>\s*<wp:extent cx=")(\d+)(" cy=")(\d+)(")/', function ($m) {
        return $m[2] > 900000 ? $m[0] : $m[1] . (int) ($m[2] * 1.25) . $m[3] . (int) ($m[4] * 1.25) . $m[5];   // only the small logo, not the signature stamp
    }, $doc);
    $doc = preg_replace_callback('/(<a:ext cx=")(\d+)(" cy=")(\d+)("\/>)/', function ($m) {
        return $m[2] > 900000 ? $m[0] : $m[1] . (int) ($m[2] * 1.25) . $m[3] . (int) ($m[4] * 1.25) . $m[5];
    }, $doc);

    $zip->addFromString('word/document.xml', $doc);
    $zip->close();

    erp_docx_add_watermark($docxPath);
}

/** Finds the table row that holds "Description of Good" and fills its cells navy with white text. */
function erp_theme_navy_heading_row(string $xml): string
{
    $pos = strpos($xml, 'Description of Good');
    if ($pos === false) return $xml;
    $start = max((int) strrpos(substr($xml, 0, $pos), '<w:tr>'), (int) strrpos(substr($xml, 0, $pos), '<w:tr '));
    $end = strpos($xml, '</w:tr>', $pos);
    if ($end === false || $start >= $end) return $xml;
    $row = substr($xml, $start, $end + 7 - $start);
    // cell fill
    $row = preg_replace_callback('/<w:tcPr>(.*?)<\/w:tcPr>/s', function ($m) {
        $inner = preg_replace('/<w:shd\b[^>]*\/>/', '', $m[1]);
        $shd = '<w:shd w:val="clear" w:color="auto" w:fill="' . ERP_THEME_NAVY . '"/>';
        // shd must come after borders / before noWrap, vAlign
        if (preg_match('/<w:(noWrap|tcMar|textDirection|tcFitText|vAlign|hideMark)\b/', $inner, $mm, PREG_OFFSET_CAPTURE)) {
            $inner = substr($inner, 0, $mm[0][1]) . $shd . substr($inner, $mm[0][1]);
        } else {
            $inner .= $shd;
        }
        return '<w:tcPr>' . $inner . '</w:tcPr>';
    }, $row);
    // white bold text
    $row = preg_replace('/<w:color w:val="[0-9A-Fa-f]{6}"\/>/', '', $row);
    $row = preg_replace('/<w:rPr>/', '<w:rPr><w:b/><w:color w:val="FFFFFF"/>', $row);
    return substr($xml, 0, $start) . $row . substr($xml, $end + 7);
}
