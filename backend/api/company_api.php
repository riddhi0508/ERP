<?php
// Companies (customers): fetch / insert / update. Now also stores the company's GST number,
// which the Proforma Invoice module uses (printed on the PI, and its state code decides IGST vs CGST + SGST).
require_once __DIR__ . '/doc_common.php';

header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, X-Auth-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header("Content-Type: application/json");

// Database Connection
include(__DIR__ . "/../config/database.php");
doc_ensure_company_gst($conn);

$action = isset($_REQUEST['action']) ? $_REQUEST['action'] : "";

/** Normalised GSTIN from the form, or an error response when it is filled in but invalid. Empty is allowed. */
function read_gst_number(): string
{
    $gst = strtoupper(preg_replace('/\s+/', '', (string) ($_POST['gst_number'] ?? '')));
    if ($gst !== '' && !doc_valid_gstin($gst)) {
        echo json_encode([
            "success" => false,
            "message" => "Invalid GST number. It must be 15 characters, e.g. 24AOHPP7393E1ZO."
        ]);
        exit;
    }
    return $gst;
}

switch ($action) {
    case "fetch":

        $result = $conn->query("SELECT * FROM company_list ORDER BY company_id ASC");
        $companies = [];
        while ($row = $result->fetch_assoc()) {
            $companies[] = $row;
        }

        echo json_encode([
            "success" => true,
            "data" => $companies
        ]);
        break;

    case "insert":

        $company_name = $_POST['company_name'];
        $company_address = $_POST['company_address'];
        $pincode = $_POST['pincode'];
        $location = $_POST['location'];
        $company_email = $_POST['company_email'];
        $company_phone = $_POST['company_phone'];
        $gst_number = read_gst_number();

        $stmt = $conn->prepare("
            INSERT INTO company_list
            (company_name, company_address, pincode, location, company_email, company_phone, gst_number)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->bind_param("sssssss", $company_name, $company_address, $pincode, $location, $company_email, $company_phone, $gst_number);

        if ($stmt->execute()) {
            echo json_encode(["success" => true, "message" => "Company added successfully."]);
        } else {
            echo json_encode(["success" => false, "message" => $stmt->error]);
        }
        $stmt->close();
        break;

    case "update":

        $company_id = $_POST['company_id'];
        $company_name = $_POST['company_name'];
        $company_address = $_POST['company_address'];
        $pincode = $_POST['pincode'];
        $location = $_POST['location'];
        $company_email = $_POST['company_email'];
        $company_phone = $_POST['company_phone'];
        $gst_number = read_gst_number();

        $stmt = $conn->prepare("
            UPDATE company_list
            SET company_name=?, company_address=?, pincode=?, location=?, company_email=?, company_phone=?, gst_number=?
            WHERE company_id=?
        ");
        $stmt->bind_param("sssssssi", $company_name, $company_address, $pincode, $location, $company_email, $company_phone, $gst_number, $company_id);

        if ($stmt->execute()) {
            echo json_encode(["success" => true, "message" => "Company updated successfully."]);
        } else {
            echo json_encode(["success" => false, "message" => $stmt->error]);
        }
        $stmt->close();
        break;

    default:
        echo json_encode(["success" => false, "message" => "Invalid action."]);
}

$conn->close();
?>
