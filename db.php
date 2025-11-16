<?php
$host = "localhost";
$user = "root";
$pass = ""; // kosongkan jika pakai XAMPP default
$db   = "todoqu"; // ganti sesuai nama database kamu di phpMyAdmin

$conn = new mysqli($host, $user, $pass, $db);

if ($conn->connect_error) {
    die(json_encode([
        "success" => false,
        "error"   => "Gagal konek ke database: " . $conn->connect_error
    ]));
}
?>
