<?php
/**
 * mail_common.php — the ONE place that knows how to e-mail a document.
 *
 * Quotation, Proforma Invoice and Purchase Order all go through the same three steps, so none of them has its own
 * mail code:  erp_doc_info()  ->  erp_doc_pdf()  ->  erp_send_mail().
 * To e-mail a new kind of document later: add a case to erp_doc_info() and erp_doc_pdf() and a label below. Nothing else changes.
 */
require_once __DIR__ . '/doc_common.php';
require_once __DIR__ . '/erp_v2_common.php';
require_once __DIR__ . '/po_common.php';
require_once __DIR__ . '/pi_common.php';
require_once __DIR__ . '/lib/phpmailer/src/Exception.php';
require_once __DIR__ . '/lib/phpmailer/src/PHPMailer.php';
require_once __DIR__ . '/lib/phpmailer/src/SMTP.php';

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as MailException;

const ERP_DOC_LABELS = ['quotation' => 'Quotation', 'pi' => 'Proforma Invoice', 'po' => 'Purchase Order'];

function erp_ensure_email_tables(mysqli $conn): void
{
    $conn->query("CREATE TABLE IF NOT EXISTS erp_email_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        doc_type VARCHAR(12) NOT NULL,              -- quotation | pi | po
        doc_id INT NOT NULL,
        doc_number VARCHAR(60) NOT NULL DEFAULT '',
        to_email VARCHAR(500) NOT NULL,
        cc_email VARCHAR(500) NOT NULL DEFAULT '',
        subject VARCHAR(255) NOT NULL DEFAULT '',
        status VARCHAR(10) NOT NULL,                -- sent | failed
        error VARCHAR(500) NOT NULL DEFAULT '',
        sent_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_email_doc (doc_type, doc_id, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

function erp_mail_config(): array
{
    $file = __DIR__ . '/../config/mail.php';
    $cfg = is_file($file) ? require $file : [];
    if (!is_array($cfg) || empty($cfg['username']) || empty($cfg['password']) || strpos((string) $cfg['password'], 'PUT-APP-PASSWORD') !== false) {
        throw new RuntimeException('E-mail is not set up yet. Open config/mail.php on the server and enter the Gmail app password.');
    }
    return $cfg;
}

/** True when config/mail.php has real credentials (the popup warns before the user writes a mail that cannot be sent). */
function erp_mail_configured(): bool
{
    try { erp_mail_config(); return true; } catch (Throwable $e) { return false; }
}

/** "a@x.com; b@y.com, c" -> [valid addresses, invalid pieces] */
function erp_parse_emails(string $text): array
{
    $valid = [];
    $bad = [];
    foreach (preg_split('/[\s,;]+/', trim($text), -1, PREG_SPLIT_NO_EMPTY) as $piece) {
        if (filter_var($piece, FILTER_VALIDATE_EMAIL)) $valid[strtolower($piece)] = $piece;
        else $bad[] = $piece;
    }
    return [array_values($valid), $bad];
}

/** What we know about a saved document: its printed number, who it is for and where the mail should go. Null when it does not exist. */
function erp_doc_info(mysqli $conn, string $type, int $id): ?array
{
    if (!isset(ERP_DOC_LABELS[$type]) || $id <= 0) return null;
    $row = null;
    switch ($type) {
        case 'quotation':
            $stmt = $conn->prepare("SELECT quotation_no AS number, client_name AS party, client_email AS email FROM quotation_anfd WHERE id = ?");
            $stmt->bind_param('i', $id);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            break;
        case 'pi':
            pi_ensure_schema($conn);
            $stmt = $conn->prepare("SELECT p.pi_number AS number, p.company_name AS party, COALESCE(c.company_email, '') AS email
                                      FROM proforma_invoices p LEFT JOIN company_list c ON c.company_id = p.company_id WHERE p.id = ?");
            $stmt->bind_param('i', $id);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            break;
        case 'po':
            po_ensure_tables($conn);
            $stmt = $conn->prepare("SELECT po_number, vendor_text, company_id FROM purchase_orders WHERE id = ?");
            $stmt->bind_param('i', $id);
            $stmt->execute();
            $po = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if ($po) {
                $companyId = po_resolve_company(po_company_names($conn), (int) ($po['company_id'] ?? 0), (string) $po['vendor_text']);
                $email = '';
                if ($companyId > 0) {
                    $c = $conn->prepare("SELECT company_email FROM company_list WHERE company_id = ?");
                    $c->bind_param('i', $companyId);
                    $c->execute();
                    $email = (string) ($c->get_result()->fetch_assoc()['company_email'] ?? '');
                    $c->close();
                }
                $row = ['number' => $po['po_number'], 'party' => po_vendor_name((string) $po['vendor_text']), 'email' => $email];
            }
            break;
    }
    if (!$row) return null;
    return [
        'type' => $type,
        'id' => $id,
        'label' => ERP_DOC_LABELS[$type],
        'number' => trim((string) $row['number']),
        'party' => trim((string) $row['party']),
        'email' => trim((string) $row['email']),
    ];
}

function erp_doc_filename(array $info): string
{
    $prefix = ['quotation' => 'Quotation', 'pi' => 'PI', 'po' => 'PO'][$info['type']];
    return $prefix . '_' . trim(preg_replace('/[^A-Za-z0-9_-]+/', '_', $info['number']), '_') . '.pdf';
}

/** The standard subject + message the popup starts with. The user can edit both before sending. */
function erp_doc_default_message(array $info, string $senderName): array
{
    $label = $info['label'];
    $no = $info['number'];
    $intro = [
        'quotation' => "Thank you for your enquiry. Please find attached our Quotation No. $no for your kind consideration.\n\nWe look forward to your valued order. Please feel free to contact us for any clarification.",
        'pi' => "Please find attached Proforma Invoice No. $no.\n\nKindly arrange the payment as per the terms mentioned in the invoice and share the payment details with us.",
        'po' => "Please find attached our Purchase Order No. $no.\n\nKindly acknowledge receipt of this order and confirm the delivery schedule.",
    ][$info['type']];
    return [
        'subject' => "$label $no — Rajyog Industries",
        'body' => "Dear Sir / Madam,\n\n$intro\n\nWarm regards,\n" . ($senderName !== '' ? $senderName . "\n" : '') . "Rajyog Industries",
    ];
}

function erp_find_soffice(): string
{
    $isWindows = stripos(PHP_OS, 'WIN') === 0;
    $candidates = $isWindows
        ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe']
        : ['/usr/bin/soffice', '/usr/bin/libreoffice', '/opt/libreoffice/program/soffice'];
    foreach ($candidates as $path) if (file_exists($path)) return $path;
    return $isWindows ? 'soffice.exe' : 'soffice';
}

/**
 * Builds the saved document's PDF with the SAME template + LibreOffice route as the "Download PDF" buttons,
 * so the attachment is identical to what the user downloads. Returns the temp PDF path (the caller deletes it).
 */
function erp_doc_pdf(mysqli $conn, array $info): string
{
    $tpl = __DIR__ . '/../templates/';
    switch ($info['type']) {
        case 'quotation':
            require_once __DIR__ . '/quotation_docx_builder.php';
            $docx = buildQuotationDocx($info['id'], $conn, $tpl . 'quotation_template.docx');
            break;
        case 'pi':
            require_once __DIR__ . '/pi_docx_builder.php';
            $docx = buildPiDocx($info['id'], $conn, $tpl . 'pi_template.docx');
            break;
        case 'po':
            require_once __DIR__ . '/po_docx_builder.php';
            $docx = buildPoDocx($info['id'], $conn, $tpl . 'po_template.docx');
            break;
        default:
            throw new RuntimeException('Unknown document type.');
    }
    $outDir = sys_get_temp_dir();
    $cmd = escapeshellarg(erp_find_soffice()) . ' --headless --norestore --convert-to pdf --outdir '
        . escapeshellarg($outDir) . ' ' . escapeshellarg($docx) . ' 2>&1';
    exec($cmd, $lines, $code);
    $pdf = preg_replace('/\.docx$/i', '.pdf', $docx);
    @unlink($docx);
    if ($code !== 0 || !file_exists($pdf)) {
        throw new RuntimeException('Could not make the PDF. LibreOffice must be installed on the server (the same one used for Download PDF).');
    }
    return $pdf;
}

/** Sends one mail with the PDF attached. Throws RuntimeException with a readable message on failure. */
function erp_send_mail(array $to, array $cc, string $subject, string $body, string $pdfPath, string $pdfName): void
{
    $cfg = erp_mail_config();
    $mail = new PHPMailer(true);
    try {
        $mail->isSMTP();
        $mail->Host = (string) $cfg['host'];
        $mail->Port = (int) $cfg['port'];
        $mail->SMTPAuth = true;
        $mail->Username = (string) $cfg['username'];
        $mail->Password = (string) $cfg['password'];
        $mail->SMTPSecure = ($cfg['secure'] ?? 'tls') === 'ssl' ? PHPMailer::ENCRYPTION_SMTPS : PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Timeout = 30;
        $mail->CharSet = 'UTF-8';
        $mail->setFrom((string) $cfg['from_email'], (string) ($cfg['from_name'] ?? ''));
        if (!empty($cfg['reply_to'])) $mail->addReplyTo((string) $cfg['reply_to']);
        foreach ($to as $a) $mail->addAddress($a);
        foreach ($cc as $a) $mail->addCC($a);
        if (!empty($cfg['bcc'])) $mail->addBCC((string) $cfg['bcc']);
        $mail->Subject = $subject;
        $mail->isHTML(false);
        $mail->Body = $body;
        $mail->addAttachment($pdfPath, $pdfName, PHPMailer::ENCODING_BASE64, 'application/pdf');
        $mail->send();
    } catch (MailException $e) {
        throw new RuntimeException('The mail server refused the message: ' . $mail->ErrorInfo);
    }
}

function erp_log_email(mysqli $conn, array $info, string $to, string $cc, string $subject, string $status, string $error, ?int $userId): void
{
    $stmt = $conn->prepare("INSERT INTO erp_email_log (doc_type, doc_id, doc_number, to_email, cc_email, subject, status, error, sent_by) VALUES (?,?,?,?,?,?,?,?,?)");
    $error = mb_substr($error, 0, 500);
    $subject = mb_substr($subject, 0, 255);
    $stmt->bind_param('sissssssi', $info['type'], $info['id'], $info['number'], $to, $cc, $subject, $status, $error, $userId);
    $stmt->execute();
    $stmt->close();
    if ($status === 'sent') erp_log_activity($conn, 'emailed', $info['type'], (int) $info['id'], $info['label'] . ' ' . $info['number'] . ' e-mailed to ' . $to);
}
