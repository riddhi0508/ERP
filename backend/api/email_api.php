<?php
// email_api.php — the shared "send this document by e-mail" service (Quotation, Proforma Invoice, Purchase Order).
//
//   GET  ?action=prepare&type=quotation|pi|po&id=5
//        -> { number, party, to, cc, subject, body, attachment_name, configured, last_sent: {to, at} | null }
//   POST ?action=send   { type, id, to, cc, subject, body }
//        -> { sent_to: [..] }   (builds the PDF, attaches it, sends it, records it in erp_email_log)
//   GET  ?action=log&type=&id=     (admin) every attempt for one document
//
// Who may use it is decided in auth_common.php -> erp_rule(): quotation / PI = admin, PO = purchase_orders.email.
require_once __DIR__ . '/mail_common.php';
doc_boot('GET, POST, OPTIONS');
include __DIR__ . '/../config/database.php';
doc_strict_mysqli();
erp_ensure_email_tables($conn);

$me = erp_current_user($conn);
$action = (string) ($_GET['action'] ?? '');
$in = erp_body();
$type = (string) ($in['type'] ?? $_GET['type'] ?? '');
$id = (int) ($in['id'] ?? $_GET['id'] ?? 0);

$info = erp_doc_info($conn, $type, $id);
if (!$info) doc_json(['success' => false, 'message' => 'That document was not found. Save it first.'], 404);

switch ($action) {
    case 'prepare': {
        $msg = erp_doc_default_message($info, (string) ($me['full_name'] ?? ''));
        $last = null;
        $stmt = $conn->prepare("SELECT to_email, created_at FROM erp_email_log WHERE doc_type = ? AND doc_id = ? AND status = 'sent' ORDER BY id DESC LIMIT 1");
        $stmt->bind_param('si', $type, $id);
        $stmt->execute();
        $r = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($r) $last = ['to' => $r['to_email'], 'at' => $r['created_at']];
        doc_json(['success' => true, 'data' => [
            'label' => $info['label'],
            'number' => $info['number'],
            'party' => $info['party'],
            'to' => $info['email'],
            'cc' => '',
            'subject' => $msg['subject'],
            'body' => $msg['body'],
            'attachment_name' => erp_doc_filename($info),
            'configured' => erp_mail_configured(),
            'last_sent' => $last,
        ]]);
    }

    case 'send': {
        [$to, $badTo] = erp_parse_emails((string) ($in['to'] ?? ''));
        [$cc, $badCc] = erp_parse_emails((string) ($in['cc'] ?? ''));
        if (count($to) === 0) doc_json(['success' => false, 'message' => 'Enter at least one valid e-mail address in "To".'], 400);
        if ($badTo || $badCc) doc_json(['success' => false, 'message' => 'These addresses are not valid: ' . implode(', ', array_merge($badTo, $badCc))], 400);
        if (count($to) + count($cc) > 10) doc_json(['success' => false, 'message' => 'Too many recipients (10 at most).'], 400);
        $subject = trim(preg_replace('/[\r\n]+/', ' ', (string) ($in['subject'] ?? '')));
        $body = trim((string) ($in['body'] ?? ''));
        if ($subject === '' || mb_strlen($subject) > 200) doc_json(['success' => false, 'message' => 'Enter a subject (up to 200 characters).'], 400);
        if ($body === '' || mb_strlen($body) > 5000) doc_json(['success' => false, 'message' => 'Enter a message (up to 5000 characters).'], 400);

        $userId = $me ? (int) $me['id'] : null;
        $pdf = '';
        try {
            erp_mail_config();   // fail early, before spending time on the PDF
            $pdf = erp_doc_pdf($conn, $info);
            erp_send_mail($to, $cc, $subject, $body, $pdf, erp_doc_filename($info));
        } catch (Throwable $e) {
            if ($pdf !== '') @unlink($pdf);
            erp_log_email($conn, $info, implode(', ', $to), implode(', ', $cc), $subject, 'failed', $e->getMessage(), $userId);
            doc_json(['success' => false, 'message' => $e->getMessage()], 200);
        }
        @unlink($pdf);
        erp_log_email($conn, $info, implode(', ', $to), implode(', ', $cc), $subject, 'sent', '', $userId);
        doc_json(['success' => true, 'data' => ['sent_to' => array_merge($to, $cc)]]);
    }

    case 'log': {
        $stmt = $conn->prepare("SELECT l.id, l.to_email, l.cc_email, l.subject, l.status, l.error, l.created_at, u.full_name AS sent_by
                                  FROM erp_email_log l LEFT JOIN erp_users u ON u.id = l.sent_by
                                 WHERE l.doc_type = ? AND l.doc_id = ? ORDER BY l.id DESC LIMIT 50");
        $stmt->bind_param('si', $type, $id);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        doc_json(['success' => true, 'data' => $rows]);
    }

    default:
        doc_json(['success' => false, 'message' => 'Invalid action.'], 400);
}
