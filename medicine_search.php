<?php
require_once __DIR__.'/includes/functions.php'; require_login();
$q='%'.($_GET['q']??'').'%';$st=$pdo->prepare('SELECT name FROM medicines WHERE name LIKE ? ORDER BY name LIMIT 10');$st->execute([$q]);
header('Content-Type: application/json');echo json_encode($st->fetchAll(PDO::FETCH_COLUMN));
