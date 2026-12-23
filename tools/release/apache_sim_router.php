<?php
/* For apache_sim.py only: run the PHP file that the rewrite rules chose, with the address the visitor typed, as Apache does. */
$file = $_SERVER['HTTP_X_SIM_FILE'] ?? '';
unset($_SERVER['HTTP_X_SIM_FILE']);
if (!str_starts_with($file, $_SERVER['DOCUMENT_ROOT'] . '/') || !is_file($file)) {
    http_response_code(404);
    return true;
}
$_SERVER['SCRIPT_FILENAME'] = $file;
$_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = substr($file, strlen($_SERVER['DOCUMENT_ROOT']));
require $file;
return true;
