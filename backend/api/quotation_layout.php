<?php
/**
 * quotation_layout.php — builds the quotation Word document so that it follows the PREVIEW page
 * (features/quotation/PdfPreviewPage.tsx): letterhead, header grid, subject, Technical Specification Sheet with banded
 * rows, Drive System / Hydraulic System tables, a navy-headed Commercial Offer table, Documents & Exclusions, sign-off,
 * then the Terms & Conditions. Word and PDF both come from this one file (the PDF is this document converted by LibreOffice).
 *
 * There is NO nozzle schedule: nozzles are left out entirely. The manhole stays, as a row of the specification table.
 *
 * Every number comes from the same rules the Preview uses (CAPACITY volumes table, base diameter, dish type, motor / gearbox
 * defaults), so the preview, the Word file and the PDF cannot disagree.
 */

require_once __DIR__ . '/vendor/autoload.php';

use PhpOffice\PhpWord\PhpWord;
use PhpOffice\PhpWord\Settings;
use PhpOffice\PhpWord\SimpleType\Jc;
use PhpOffice\PhpWord\SimpleType\TblWidth;
use PhpOffice\PhpWord\Shared\Converter;
use PhpOffice\PhpWord\Style\Table as TableStyle;

const QL_FONT = 'Cambria';       // all text
const QL_NAME_FONT = 'Revue';    // the company name only
const QL_NAVY = '172C4D';       // tailwind navy-700
const QL_NAVY_DARK = '112139';  // navy-800
const QL_INK = '1E293B';        // ink-800
const QL_INK_MID = '475569';    // ink-600
const QL_INK_SOFT = '64748B';   // ink-500
const QL_LINE = 'E2E8EF';       // ink-200
const QL_BAND = 'F7F9FB';       // ink-50
const QL_W = 10091;             // usable width in twips (A4 minus 1.6 cm margins)

/** Same table as CAPACITY_VOLUMES_LTR in anfdCalculations.ts. */
function ql_capacity_volumes(string $capacity): ?array
{
    static $t = [
        '1KL' => [1000, 400], '1.5KL' => [1500, 600], '2KL' => [2000, 800], '3KL' => [3000, 1200],
        '5KL' => [5000, 1900], '6KL' => [6000, 2550], '7KL' => [7000, 3150], '10KL' => [10000, 4300],
    ];
    return $t[strtoupper(preg_replace('/\s+/', '', $capacity))] ?? null;
}

function ql_product_name(string $code): string
{
    static $n = [
        'ANF' => 'Agitated Nutsche Filter', 'ANFD' => 'Agitated Nutsche Filter Dryer', 'RCVD' => 'Rotary Cone Vacuum Dryer',
        'RVPD' => 'Rotary Vacuum Paddle Dryer', 'REACTOR' => 'Process Reactor', 'TANKS' => 'Storage Tanks',
    ];
    return $n[$code] ?? $code;
}

function ql_num(float $v): string
{
    return (floor($v) == $v) ? (string) (int) $v : rtrim(rtrim(number_format($v, 3, '.', ''), '0'), '.');
}

/** "Shell thickness" value the way the preview prints it. */
function ql_thk(array $map, string $key): string
{
    $v = $map[$key] ?? null;
    return ($v === null || (float) $v <= 0) ? '— (see BOM)' : ql_num((float) $v) . ' Thk. mm';
}

function ql_equipment_description(array $row): string
{
    $label = (($row['variation'] ?? '') === 'Non GMP') ? 'N-GMP' : 'GMP';
    return trim(sprintf('%s %s %s%s', $row['capacity'], $label, ql_product_name((string) $row['product']),
        !empty($row['design_type']) ? " ({$row['design_type']})" : ''));
}

/** The few spec values that change from quotation to quotation (everything else in the spec tables is fixed wording). */
const QL_SPEC_KEYS = ['contact_parts', 'diameter', 'working_volume', 'cake_volume', 'filter_area', 'dish_end', 'shell_thk', 'dish_thk', 'bottom_thk', 'manhole_bore', 'motor', 'gearbox'];

function ql_spec_values(array $row, array $thk, array $meta): array
{
    $capacity = (string) ($row['capacity'] ?? '');
    $idMm = anfd_baseDiameter($capacity);
    $area = (M_PI / 4) * ($idMm / 1000) ** 2;
    $vol = ql_capacity_volumes($capacity);
    return [
        'contact_parts' => (($row['variation'] ?? '') === 'Non GMP') ? 'SS 316 / MS' : 'SS 316 / SS 316',
        'diameter' => "$idMm ID mm",
        'working_volume' => $vol ? indian_number_format((float) $vol[0], 0) . ' LTR' : '—',
        'cake_volume' => $vol ? indian_number_format((float) $vol[1], 0) . ' LTR' : '—',
        'filter_area' => number_format($area, 1, '.', '') . ' M²',
        'dish_end' => $capacity === '5 KL' ? 'Ellipsoidal' : 'Torispherical',
        'shell_thk' => ql_thk($thk, 'SHELL'),
        'dish_thk' => ql_thk($thk, 'DISH'),
        'bottom_thk' => ql_thk($thk, 'BOTTOM PLATE'),
        'manhole_bore' => (string) ($meta['manholeId'] ?? anfd_defaultManholeId($capacity)),
        'motor' => !empty($row['motor_name']) ? $row['motor_name'] : anfd_defaultMotorHp($capacity) . ' HP',
        'gearbox' => !empty($row['gearbox_name']) ? $row['gearbox_name'] : anfd_defaultGearboxModel($capacity),
    ];
}

/** The rows of the three specification tables. $v = real values, or '${placeholders}' when the Word template is being made. */
function ql_spec_tables(array $v): array
{
    $spec = [
        ['Contact / Non-Contact Part', $v['contact_parts']],
        ['Design Pressure', 'Vessel: F.V. to 3 Kg/cm² · Limpet: 4 Kg/cm²'],
        ['Design Temperature', 'Vessel: 150 °C · Limpet: 150 °C'],
        ['Hydro-test Pressure', 'Vessel: 4 Kg/cm² · Limpet: 5.2 Kg/cm²'],
        ['Diameter of the Equipment', $v['diameter']],
        ['Working Volume', $v['working_volume']],
        ['Max. Cake Volume', $v['cake_volume']],
        ['Filter Area (Nominal)', $v['filter_area']],
        ['Dish End Type', $v['dish_end']],
        ['Shell Thickness', $v['shell_thk']],
        ['Dish Thickness', $v['dish_thk']],
        ['Bottom Plate Thickness', $v['bottom_thk']],
        ['Limpet Coil', '3 Thk. Half cut mm'],
        ['Bottom Limpet', '3 Thk. Half cut mm'],
        ['Agitator Shaft', 'Hollow Heated shaft'],
        ['Agitator Blade Type', 'Specially designed S-type for pressing & cutting of the material cake'],
        ['Bottom Arrangement', 'Flat bottom covered with bottom limpet for heating & stiffener support; filter cloth fixed on bottom plate with SS Patti, with M.L. collection manifold'],
        ['Filter Medium', 'P.P. Woven cloth, 10 to 15 Microns'],
        ['Product Filter', '5 Micron P.P. Woven Filter bag for air/nitrogen purging; hinged cover'],
        ['Manhole', $v['manhole_bore'] . ' mm ID — SS 316 clad on MS Flange'],
        ['Sight & Light Glass', 'Provided with Teflon wiper assembly'],
        ['Spray Pipe', 'Spray ring with perforation holes inside the vessel top dish for cake washing & cleaning'],
        ['"O" Ring & Gasket', 'Silicon "O" Rings & PTFE packing'],
        ['Rotary Union', 'Two-way type Rotary Joint, Std. Make (MS)'],
        ['Vessel Support', '4 Nos. Leg (MS)'],
        ['Finishing', 'Internal 240 Grit mirror polish; external SS acid-washed, MS parts epoxy painted'],
        ['Covering Guard', 'Agitator stool assembly covered with MS sheet'],
    ];
    $drive = [
        ['Electrical Motor for Agitator', $v['motor'] . ' Flameproof, IIA/IIB Group, F Class, IE-2'],
        ['Gear Box', $v['gearbox'] . ' — Helical Parallel Hollow Shaft with Key-way'],
        ['Agitator Seal', 'Stuffing box with Gland Packing'],
        ['Electrical Push Button Station (Flameproof)', 'Hydraulic motor On/Off · Agitator Reverse/Forward/Stop · Emergency Stop'],
        ['Electrical Control Panel (Non-Flameproof)', 'MCB for motor, contactors, overload relays, RYB indicator, and timer'],
    ];
    $hyd = [
        ['Hydraulic Power-pack', 'Lever operated, 1 HP × 1440 RPM Flameproof, IIA/IIB Group, F Class, IE-2'],
        ['Hydraulic Power Pack Controls', 'Agitator Up/Down lever · Discharge Valve Open/Close lever'],
        ['Hydraulic Cylinders', 'Agitator Up/Down: 2 Nos. MS · Discharge Valve Plug: 1 No. MS'],
    ];
    return [$spec, $drive, $hyd];
}

function ql_terms(): array
{
    return [
        ['ORDER CONFIRMATION', 'All orders placed on us directly to our mentioned address. Order confirms only after receipt of an advance payment.'],
        ['PRICES', 'All prices quoted are Ex-works exclusives of duties, Taxes, Octroi, and Transit Insurance, Packing as applicable at the time of delivery.'],
        ['TERMS OF PAYMENT', "40 % Advance against order &\nBalance 60% along with tax against Performa Invoice."],
        ['PACKING & FORWARDING', 'Packing wherever we shall do necessary in accordance with our standard practice. 2% packing charges will be payable by the client.'],
        ['TRANSIT INSURANCE AND FRIGHT', 'IN Client’s scope'],
        ['DELIVERY PERIOD', '12-14 Week'],
        ['DRAWINGS', 'We will submit the General Arrangement Drawing for approval. PDF copy of the G.A. Drawing will be emailed for approval.'],
        ['COMISSIONING', 'Installation of the equipment shall be the responsibility of the purchaser with cost. Installation of including all piping, valves, utilities, etc as per our “Operating & Maintenance Manual” While commissioning of the equipment our commissioning engineer will guide you through whole process & give guidance to your operator.'],
        ['CANCELLATION', 'Order received and acknowledged by us shall not be cancellation for any reason whatsoever. However, if the purchaser unilaterally cancels the order, 25% of the basic contract value shall be forfeited and no claim shall be entertained on this issue.'],
        ['VISIT CHARGES', 'Only 1 Visit is free & after that VISIT Charges are applicable'],
        ['WARRANTY', 'The above equipment is covered with warranty for 12 months from the date of dispatch. Damage to the equipment due to improper use or due to chemical corrosion is beyond the scope of this warranty'],
        ['VALIDITY OF OFFER', 'This offers valid for a period 7 days from this day onwards.'],
    ];
}

// ------------------------------------------------------------------------------------------------ drawing helpers

function ql_text($cell, string $text, array $font = [], array $para = []): void
{
    $font += ['name' => QL_FONT, 'size' => 9, 'color' => QL_INK];
    $para += ['spaceAfter' => 0, 'spaceBefore' => 0];
    foreach (explode("\n", $text) as $i => $line) $cell->addText($line, $font, $para);
}

function ql_heading($section, string $text, bool $big = true): void
{
    $section->addText($text, ['name' => QL_FONT, 'bold' => true, 'size' => $big ? 11.5 : 10, 'color' => QL_NAVY_DARK],
        $big ? ['borderBottomSize' => 12, 'borderBottomColor' => QL_NAVY, 'spaceBefore' => 200, 'spaceAfter' => 120, 'keepNext' => true]
             : ['spaceBefore' => 200, 'spaceAfter' => 80, 'keepNext' => true]);
}

function ql_label_value_table($section, array $rows): void
{
    $table = $section->addTable(['borderSize' => 4, 'borderColor' => QL_LINE, 'cellMargin' => 70, 'layout' => TableStyle::LAYOUT_FIXED]);
    $w1 = (int) (QL_W / 3);
    foreach ($rows as $i => [$label, $value]) {
        $table->addRow(null, ['cantSplit' => true]);
        // no cell background: the logo watermark must show through every table
        ql_text($table->addCell($w1, ['valign' => 'top']), $label, ['bold' => true, 'size' => 9, 'color' => '334155']);
        ql_text($table->addCell(QL_W - $w1, ['valign' => 'top']), $value, ['size' => 9, 'color' => QL_INK_MID]);
    }
}

/** @param array<int,string> $items */
function ql_numbered($cell, array $items): void
{
    foreach ($items as $i => $t) ql_text($cell, ($i + 1) . '. ' . $t, ['size' => 8.5, 'color' => QL_INK_MID], ['spaceAfter' => 60]);
}

/**
 * Builds the document and returns the path of the temp .docx.
 *
 * @param array $row    quotation_anfd row
 * @param array $thk    UPPER-CASED item description => thickness
 */
function quotation_build_layout_docx(array $row, array $thk, ?string $templateOut = null): string
{
    // $templateOut set  => write the EDITABLE WORD TEMPLATE (same design, ${placeholders} instead of real values) to that path.
    $tpl = $templateOut !== null;
    $ph = fn(string $k): string => '${' . $k . '}';
    Settings::setOutputEscapingEnabled(true);
    $meta = [];
    if (!empty($row['meta']) && is_array($d = json_decode($row['meta'], true))) $meta = $d;

    $pw = new PhpWord();
    $pw->setDefaultFontName(QL_FONT);
    $pw->setDefaultFontSize(9);
    $pw->getDocInfo()->setTitle($tpl ? 'Quotation template' : 'Quotation ' . $row['quotation_no'])->setCreator('Rajyog Industries');

    $section = $pw->addSection([
        'pageSizeW' => Converter::cmToTwip(21), 'pageSizeH' => Converter::cmToTwip(29.7),
        'marginLeft' => Converter::cmToTwip(1.6), 'marginRight' => Converter::cmToTwip(1.6),
        'marginTop' => Converter::cmToTwip(1.3), 'marginBottom' => Converter::cmToTwip(1.4),
        'footerHeight' => Converter::cmToTwip(0.6),
    ]);
    $footer = $section->addFooter();
    $fr = $footer->addTextRun(['alignment' => Jc::CENTER]);
    $ff = ['name' => QL_FONT, 'size' => 7.5, 'color' => QL_INK_SOFT];
    $fr->addText('Quotation ' . ($tpl ? $ph('quotation_no') : $row['quotation_no']) . '   ·   Page ', $ff);
    $fr->addField('PAGE', [], [], null)->setFontStyle($ff);
    $fr->addText(' of ', $ff);
    $fr->addField('NUMPAGES', [], [], null)->setFontStyle($ff);

    // ---- Letterhead
    $lh = $section->addTable(['layout' => TableStyle::LAYOUT_FIXED, 'cellMargin' => 40]);
    $lh->addRow();
    $logoCell = $lh->addCell(1500, ['valign' => 'center', 'borderBottomSize' => 16, 'borderBottomColor' => QL_NAVY]);
    $logo = __DIR__ . '/../templates/rajyog_logo.png';
    if (is_file($logo)) $logoCell->addImage($logo, ['width' => 55.2, 'height' => 78, 'wrappingStyle' => 'inline']);   // larger logo (was 52 pt high)
    $txt = $lh->addCell(QL_W - 1500, ['valign' => 'center', 'borderBottomSize' => 16, 'borderBottomColor' => QL_NAVY]);
    $c = ['alignment' => Jc::CENTER, 'spaceAfter' => 20];
    ql_text($txt, 'RAJYOG INDUSTRIES', ['name' => QL_NAME_FONT, 'bold' => true, 'size' => 17, 'color' => QL_NAVY_DARK], $c);
    ql_text($txt, 'Manufacturing of Chemical & Pharmaceutical Equipment', ['size' => 8.5, 'color' => QL_INK_SOFT], $c);
    ql_text($txt, 'Plot No. 5209, Near Seven Water Tank, GIDC, Ankleshwar, Gujarat – 393002 (02646-238483 / 9099021320 / 9099022320 / 9979544756)', ['size' => 7, 'color' => QL_INK_SOFT], $c);
    ql_text($txt, 'Email: Info@rajyogind.com / rajind.ank23@yahoo.com · www.rajyogind.com', ['size' => 7, 'color' => QL_INK_SOFT], $c);

    // ---- Header grid (Quotation No., PO No., PO Date, Date, Client Name, Location)
    if ($tpl) {
        // labels are placeholders too, so a quotation without a PO shows no empty "PO NO." box
        $cells = [['Quotation No.', $ph('quotation_no')], [$ph('po_no_label'), $ph('po_no')], [$ph('po_date_label'), $ph('po_date')],
                  ['Date', $ph('quotation_date')], ['Client Name', $ph('client_name')], ['Location', $ph('client_location')]];
    } else {
        $cells = [['Quotation No.', (string) $row['quotation_no']]];
        $hasPo = trim((string) ($row['po_number'] ?? '')) !== '';
        if ($hasPo) $cells[] = ['PO No.', trim((string) $row['po_number'])];
        if ($hasPo && !empty($row['po_date'])) $cells[] = ['PO Date', date('d M Y', strtotime($row['po_date']))];
        $cells[] = ['Date', date('d M Y', strtotime($row['quotation_date']))];
        $cells[] = ['Client Name', trim((string) $row['client_name']) ?: '—'];
        $cells[] = ['Location', trim((string) $row['client_location']) ?: '—'];
    }
    $grid = $section->addTable(['layout' => TableStyle::LAYOUT_FIXED, 'cellMargin' => 60]);
    $colW = (int) (QL_W / 4);
    foreach (array_chunk($cells, 4) as $chunk) {
        $grid->addRow();
        for ($i = 0; $i < 4; $i++) {
            $cell = $grid->addCell($colW, ['borderBottomSize' => 4, 'borderBottomColor' => QL_LINE]);
            if (isset($chunk[$i])) {
                ql_text($cell, strpos($chunk[$i][0], '${') === 0 ? $chunk[$i][0] : strtoupper($chunk[$i][0]), ['bold' => true, 'size' => 6.5, 'color' => '94A3B8']);
                ql_text($cell, $chunk[$i][1], ['bold' => true, 'size' => 9.5, 'color' => '0F172A']);
            } else {
                ql_text($cell, ' ');
            }
        }
    }

    // ---- Title + subject
    $equip = $tpl ? $ph('equipment') : ql_equipment_description($row);
    $section->addText('QUOTATION', ['name' => QL_FONT, 'bold' => true, 'size' => 12, 'color' => QL_NAVY_DARK], ['alignment' => Jc::CENTER, 'spaceBefore' => 200, 'spaceAfter' => 60]);
    $tr = $section->addTextRun(['alignment' => Jc::CENTER, 'spaceAfter' => 80]);
    $tr->addText('Subject: ', ['name' => QL_FONT, 'bold' => true, 'size' => 9.5, 'color' => '334155']);
    $tr->addText('Quotation for ' . $equip, ['name' => QL_FONT, 'size' => 9.5, 'color' => '334155']);

    // ---- Technical specification (the Preview shows it for the ANFD product only)
    if ($tpl || ($row['product'] ?? '') === 'ANFD') {
        $vals = $tpl ? array_combine(QL_SPEC_KEYS, array_map($ph, QL_SPEC_KEYS)) : ql_spec_values($row, $thk, $meta);
        [$spec, $drive, $hyd] = ql_spec_tables($vals);
        // the whole specification part only exists for ANFD quotations: these two marker lines switch it on/off
        if ($tpl) $section->addText('${spec_section}', ['name' => QL_FONT, 'size' => 6, 'color' => 'BBBBBB'], ['spaceAfter' => 0]);
        ql_heading($section, 'TECHNICAL SPECIFICATION SHEET');
        $section->addText('Cylindrical, vertical vessel with top dish end and flat bottom, fixed type, with heating limpet coil on top shell & bottom. Vessel supported on 4 Nos. legs; agitator assembly mounted on top dish end; hydraulic power pack mounted on the vessel for easy operation. Plug-type discharge valve on shell with hinge for easy operation & maintenance.',
            ['name' => QL_FONT, 'size' => 8.5, 'color' => QL_INK_MID], ['spaceAfter' => 100]);
        ql_label_value_table($section, $spec);
        ql_heading($section, 'Drive System Detail', false);
        ql_label_value_table($section, $drive);
        ql_heading($section, 'Hydraulic System', false);
        ql_label_value_table($section, $hyd);
        if ($tpl) $section->addText('${/spec_section}', ['name' => QL_FONT, 'size' => 6, 'color' => 'BBBBBB'], ['spaceAfter' => 0]);
    }

    // ---- Commercial offer (one lump-sum line, like the preview)
    ql_heading($section, 'COMMERCIAL OFFER');
    $offer = $section->addTable(['borderSize' => 4, 'borderColor' => QL_LINE, 'cellMargin' => 90, 'layout' => TableStyle::LAYOUT_FIXED]);
    $w = [900, QL_W - 900 - 1300 - 2300, 1300, 2300];
    $offer->addRow();
    foreach (['SR. NO.', 'EQUIPMENT DESCRIPTION', 'QTY.', 'PRICE / EACH'] as $i => $h) {
        ql_text($offer->addCell($w[$i], ['bgColor' => QL_NAVY, 'valign' => 'center']), $h, ['bold' => true, 'size' => 8, 'color' => 'FFFFFF'], ['alignment' => $i >= 2 ? Jc::END : Jc::START]);
    }
    $offer->addRow();
    ql_text($offer->addCell($w[0]), '1.', ['size' => 9.5]);
    ql_text($offer->addCell($w[1]), $equip, ['size' => 9.5, 'bold' => true]);
    ql_text($offer->addCell($w[2]), '1 No.', ['size' => 9.5, 'color' => '334155'], ['alignment' => Jc::END]);
    ql_text($offer->addCell($w[3]), '₹' . ($tpl ? $ph('grand_total') : indian_number_format((float) $row['grand_total'], 0)) . ' /-', ['size' => 10.5, 'bold' => true, 'color' => QL_NAVY_DARK], ['alignment' => Jc::END]);
    $section->addText('Prices quoted are Ex-works, exclusive of duties & taxes. Valid for 7 days from the quotation date.', ['name' => QL_FONT, 'size' => 7.5, 'color' => QL_INK_SOFT], ['spaceBefore' => 80, 'spaceAfter' => 60]);

    // ---- Documents & exclusions
    ql_heading($section, 'DOCUMENTS & EXCLUSIONS');
    $de = $section->addTable(['layout' => TableStyle::LAYOUT_FIXED, 'cellMargin' => 60]);
    $de->addRow();
    $left = $de->addCell((int) (QL_W / 2));
    $right = $de->addCell(QL_W - (int) (QL_W / 2));
    ql_text($left, 'DOCUMENTS', ['bold' => true, 'size' => 8, 'color' => '334155'], ['spaceAfter' => 80]);
    ql_numbered($left, [
        'Installation, Operation and maintenance manual.',
        'Test certificates of main raw materials used for the fabrication of the equipment. Guarantee / Warranty Certificates of bought out items as supplied by the vendors.',
    ]);
    ql_text($right, 'EXCLUSIONS', ['bold' => true, 'size' => 8, 'color' => '334155'], ['spaceAfter' => 80]);
    ql_numbered($right, [
        "Inter-connecting pipelines for the equipment's, valves & instruments.",
        'Utilities & Civil works',
        'Electrical wiring between FLP & NFLP Panel',
        'Hydraulic Oils in Powerpack',
        'Condenser & Receiver for Drying',
        'Online Sampling Valve',
        'Any other item which is not mentioned above.',
    ]);

    // ---- Sign-off
    $section->addText('Thanks & Regards From,', ['name' => QL_FONT, 'size' => 9.5, 'color' => '334155'], ['spaceBefore' => 360, 'spaceAfter' => 20, 'borderTopSize' => 4, 'borderTopColor' => QL_LINE]);
    // authorised signature + company stamp, between the greeting and the company name (as in the approved Word sample)
    $stamp = __DIR__ . '/../templates/rajyog_stamp.png';
    if (is_file($stamp)) $section->addTextRun(['spaceAfter' => 20, 'keepNext' => true])->addImage($stamp, ['width' => 101.4, 'height' => 61.9, 'wrappingStyle' => 'inline']);
    $section->addText('RAJYOG INDUSTRIES,', ['name' => QL_FONT, 'bold' => true, 'size' => 10, 'color' => QL_NAVY_DARK], ['spaceAfter' => 0]);

    // ---- Terms & conditions (kept from the original document: not shown on the Preview, but contractual)
    $section->addPageBreak();
    ql_heading($section, 'TERMS & CONDITIONS');
    $tc = $section->addTable(['borderSize' => 4, 'borderColor' => QL_LINE, 'cellMargin' => 80, 'layout' => TableStyle::LAYOUT_FIXED]);
    $tw = [800, 2700, QL_W - 3500];
    $tc->addRow();
    foreach (['SR. NO.', 'DESCRIPTION', 'CONDITION'] as $i => $h) ql_text($tc->addCell($tw[$i], ['bgColor' => QL_NAVY]), $h, ['bold' => true, 'size' => 8, 'color' => 'FFFFFF']);
    foreach (ql_terms() as $i => [$k, $v]) {
        $tc->addRow(null, ['cantSplit' => true]);
        ql_text($tc->addCell($tw[0], ['valign' => 'top']), ($i + 1) . '.', ['size' => 9]);
        ql_text($tc->addCell($tw[1], ['valign' => 'top']), $k, ['bold' => true, 'size' => 9, 'color' => '334155']);
        ql_text($tc->addCell($tw[2], ['valign' => 'top']), $v, ['size' => 9, 'color' => QL_INK_MID]);
    }

    if ($tpl) {
        $tmp = $templateOut;
    } else {
        $safe = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) $row['quotation_no']);
        $tmp = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'quo_' . $safe . '_' . uniqid() . '.docx';
    }
    \PhpOffice\PhpWord\IOFactory::createWriter($pw, 'Word2007')->save($tmp);
    require_once __DIR__ . '/docx_theme.php';
    erp_docx_add_watermark($tmp);   // faded Rajyog logo behind all pages (tables are see-through)
    return $tmp;
}


/**
 * Fills the Word template with a saved quotation. Placeholders in the template are written ${like_this}; the full list is in
 * templates/TEMPLATE_GUIDE.md. Text is XML-escaped by PhpWord. Returns the path of the temp .docx.
 */
function quotation_fill_template(array $row, array $thk, string $templatePath): string
{
    Settings::setOutputEscapingEnabled(true);
    $meta = [];
    if (!empty($row['meta']) && is_array($d = json_decode($row['meta'], true))) $meta = $d;

    $hasPo = trim((string) ($row['po_number'] ?? '')) !== '';
    $hasPoDate = $hasPo && !empty($row['po_date']);
    $values = [
        'quotation_no' => (string) $row['quotation_no'],
        'quotation_date' => date('d M Y', strtotime($row['quotation_date'])),
        'client_name' => trim((string) $row['client_name']) ?: '—',
        'client_location' => trim((string) $row['client_location']) ?: '—',
        'equipment' => ql_equipment_description($row),
        'grand_total' => indian_number_format((float) $row['grand_total'], 0),
        // a quotation with no PO shows no empty "PO NO." box: label and value are both blank
        'po_no_label' => $hasPo ? 'PO NO.' : '',
        'po_no' => $hasPo ? trim((string) $row['po_number']) : '',
        'po_date_label' => $hasPoDate ? 'PO DATE' : '',
        'po_date' => $hasPoDate ? date('d M Y', strtotime($row['po_date'])) : '',
    ] + ql_spec_values($row, $thk, $meta);

    $tp = new \PhpOffice\PhpWord\TemplateProcessor($templatePath);
    foreach ($values as $k => $v) $tp->setValue($k, (string) $v);
    // Word often splits a ${placeholder} into several pieces while it is being edited; TemplateProcessor repairs that when it loads.
    // The two block markers are turned into plain sentinels here so the block step below can find them however Word saved them.
    $tp->setValue('spec_section', '[[SPEC_START]]');
    $tp->setValue('/spec_section', '[[SPEC_END]]');

    $safe = preg_replace('/[^A-Za-z0-9_-]/', '_', (string) $row['quotation_no']);
    $tmp = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'quo_' . $safe . '_' . uniqid() . '.docx';
    $tp->saveAs($tmp);
    // The specification part (between the ${spec_section} and ${/spec_section} lines) belongs to ANFD quotations only:
    // other products lose the whole block, ANFD just loses the two marker lines.
    ql_resolve_spec_block($tmp, ($row['product'] ?? '') === 'ANFD');
    return $tmp;
}

function ql_resolve_spec_block(string $docx, bool $keep): void
{
    $zip = new \ZipArchive();
    if ($zip->open($docx) !== true) return;
    $xml = $zip->getFromName('word/document.xml');
    $m1 = strpos($xml, '[[SPEC_START]]');
    $m2 = strpos($xml, '[[SPEC_END]]');
    if ($m1 === false || $m2 === false || $m2 < $m1) { $zip->close(); return; }
    $p = static fn(int $pos): int => max((int) strrpos(substr($xml, 0, $pos), '<w:p>'), (int) strrpos(substr($xml, 0, $pos), '<w:p '));
    $startOfFirst = $p($m1);
    $endOfFirst = strpos($xml, '</w:p>', $m1) + 6;
    $startOfLast = $p($m2);
    $endOfLast = strpos($xml, '</w:p>', $m2) + 6;
    if ($keep) {
        // remove the later marker first so offsets of the earlier one stay valid
        $xml = substr($xml, 0, $startOfLast) . substr($xml, $endOfLast);
        $xml = substr($xml, 0, $startOfFirst) . substr($xml, $endOfFirst);
    } else {
        $xml = substr($xml, 0, $startOfFirst) . substr($xml, $endOfLast);
    }
    $zip->addFromString('word/document.xml', $xml);
    $zip->close();
}
