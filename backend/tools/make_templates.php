<?php
/**
 * tools/make_templates.php — (re)creates the three Word templates in ../templates/.
 *
 *   php tools/make_templates.php
 *
 * You normally never need this: the templates are ready-made and you just edit them in Word.
 * Run it only to go BACK to the standard design (it overwrites quotation_template.docx; for PI and PO it needs the plain
 * originals saved as templates/originals/pi_template.docx and po_template.docx, otherwise those two are skipped).
 */
require_once __DIR__ . '/../api/quotation_docx_builder.php';   // pulls in vendor autoload + anfd_* helpers
require_once __DIR__ . '/../api/quotation_layout.php';
require_once __DIR__ . '/../api/docx_theme.php';

$dir = __DIR__ . '/../templates';

// 1. Quotation: same design as the live quotation, with ${placeholders}
@unlink("$dir/quotation_template.docx");
quotation_build_layout_docx([], [], "$dir/quotation_template.docx");
echo "quotation_template.docx written\n";

// 2. PI / PO: take the plain original, give it the Rajyog theme (fonts, colours, see-through tables, watermark)
foreach (['pi', 'po'] as $k) {
    $orig = "$dir/originals/{$k}_template.docx";
    if (!is_file($orig)) { echo "skipped {$k}_template.docx (no $orig)\n"; continue; }
    copy($orig, "$dir/{$k}_template.docx");
    erp_docx_apply_theme("$dir/{$k}_template.docx", $k);
    echo "{$k}_template.docx written\n";
}
