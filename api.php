<?php
// ... header CORS & include db.php seperti versi debug sebelumnya ...
include __DIR__ . "/db.php";

// setelah include db.php dan header
$method = $_SERVER['REQUEST_METHOD'];

switch ($method) {
    case 'GET':
        $minggu = isset($_GET['minggu']) ? (int)$_GET['minggu'] : date('W');
        // Urutkan berdasarkan urutan (urutan asc) lalu id
        $result = $conn->query("SELECT * FROM aktivitas WHERE minggu=$minggu ORDER BY urutan ASC, id ASC");
        $data = [];
        while ($row = $result->fetch_assoc()) $data[] = $row;
        echo json_encode($data);
        break;

    case 'POST':
        $input = json_decode(file_get_contents('php://input'), true);
        $aktifitas = $conn->real_escape_string($input['aktifitas'] ?? '');
        $status = $conn->real_escape_string($input['status'] ?? 'belum');
        $minggu = isset($input['minggu']) ? (int)$input['minggu'] : (int)date('W');

        // determine urutan: max(urutan)+1 untuk minggu tersebut
        $r = $conn->query("SELECT COALESCE(MAX(urutan),0) as m FROM aktivitas WHERE minggu=$minggu");
        $mrow = $r->fetch_assoc();
        $next = (int)$mrow['m'] + 1;

        $sql = "INSERT INTO aktivitas (aktifitas, status, minggu, urutan) VALUES ('$aktifitas', '$status', $minggu, $next)";
        if ($conn->query($sql)) {
            echo json_encode(["success" => true, "id" => $conn->insert_id, "urutan" => $next]);
        } else {
            echo json_encode(["success" => false, "error" => $conn->error]);
        }
        break;

    case 'PUT':
        $input = json_decode(file_get_contents('php://input'), true);
        if (!$input) {
            echo json_encode(["success"=>false,"error"=>"No JSON body"]);
            exit;
        }

        // Case A: update single item fields (status/aktifitas/urutan)
        if (isset($input['id'])) {
            $id = (int)$input['id'];
            $updates = [];
            if (isset($input['status'])) $updates[] = "status='" . $conn->real_escape_string($input['status']) . "'";
            if (isset($input['aktifitas'])) $updates[] = "aktifitas='" . $conn->real_escape_string($input['aktifitas']) . "'";
            if (isset($input['urutan'])) $updates[] = "urutan=" . (int)$input['urutan'];
            if (count($updates) > 0) {
                $sql = "UPDATE aktivitas SET " . implode(",", $updates) . " WHERE id=$id";
                $ok = $conn->query($sql);
                echo json_encode(["success"=>$ok, "error"=>$conn->error]);
            } else {
                echo json_encode(["success"=>false,"error"=>"No fields to update"]);
            }
            exit;
        }

        // Case B: batch positions update (positions array)
        if (isset($input['positions']) && is_array($input['positions'])) {
            $conn->begin_transaction();
            $allOk = true;
            foreach ($input['positions'] as $p) {
                $iid = (int)$p['id'];
                $ur = (int)$p['urutan'];
                $q = "UPDATE aktivitas SET urutan=$ur WHERE id=$iid";
                if (!$conn->query($q)) {
                    $allOk = false;
                    break;
                }
            }
            if ($allOk) {
                $conn->commit();
                echo json_encode(["success"=>true]);
            } else {
                $conn->rollback();
                echo json_encode(["success"=>false,"error"=>$conn->error]);
            }
            exit;
        }

        echo json_encode(["success"=>false,"error"=>"Unrecognized PUT body"]);
        break;

    case 'DELETE':
        // accept id via query string or body
        parse_str(file_get_contents("php://input"), $_DELETE);
        $id = isset($_DELETE['id']) ? (int)$_DELETE['id'] : (isset($_GET['id']) ? (int)$_GET['id'] : 0);
        if (!$id) {
            echo json_encode(["success" => false, "error" => "Missing id"]);
            exit;
        }
        $sql = "DELETE FROM aktivitas WHERE id=$id";
        if ($conn->query($sql)) {
            echo json_encode(["success" => true]);
        } else {
            echo json_encode(["success" => false, "error" => $conn->error]);
        }
        break;

    default:
        http_response_code(405);
        echo json_encode(["success" => false, "error" => "Method not allowed"]);
}
