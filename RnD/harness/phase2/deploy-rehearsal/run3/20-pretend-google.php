<?php
/* A pretend Google for the rehearsal: the server accepts its tokens only with "env" local and its public key in the config ("google_keys"),
   the same hook the project's own tests use (server/src/Auth/SignIn.php). Nothing of the real Google is touched.
     php 20-pretend-google.php KEYFILE keyset                    prints the public key set as PHP (for the config)
     php 20-pretend-google.php KEYFILE token NONCE AUD '{"sub":"...","email":"...","hd":"...","given_name":"...","family_name":"..."}' */
[$file, $what] = [$argv[1], $argv[2]];
if (!is_file($file)) { openssl_pkey_export(openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]), $pem); file_put_contents($file, $pem); chmod($file, 0600); }
$key = openssl_pkey_get_private(file_get_contents($file));
$b64 = fn (string $raw): string => rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
if ($what === 'keyset') {
    $rsa = openssl_pkey_get_details($key)['rsa'];
    echo var_export(['keys' => [['kid' => 'k1', 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'n' => $b64($rsa['n']), 'e' => $b64($rsa['e'])]]], true);
    exit;
}
$claims = json_decode($argv[5], true) + ['iss' => 'https://accounts.google.com', 'aud' => $argv[4], 'email_verified' => true, 'nonce' => $argv[3], 'iat' => time(), 'exp' => time() + 3600];
$text = $b64(json_encode(['alg' => 'RS256', 'kid' => 'k1', 'typ' => 'JWT'])) . '.' . $b64(json_encode(array_filter($claims, fn ($v) => $v !== null)));
openssl_sign($text, $sig, $key, OPENSSL_ALGO_SHA256);
echo "$text." . $b64($sig);
