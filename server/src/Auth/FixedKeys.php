<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/** A given key list, in the shape Google publishes. Tests sign their own tokens with it. */
final class FixedKeys implements KeySource
{
    /** @var array<string,string> */
    private readonly array $pems;

    public function __construct(array $keySet)
    {
        $this->pems = self::pems($keySet);
    }

    public function pem(string $kid): ?string
    {
        return $this->pems[$kid] ?? null;
    }

    /**
     * {"keys": [{kid, kty, n, e, ...}]} to kid => PEM. Anything but an RSA signing key of 2048 bits or more is left out.
     * @return array<string,string>
     */
    public static function pems(array $keySet): array
    {
        $out = [];
        foreach (is_array($keySet['keys'] ?? null) ? $keySet['keys'] : [] as $key) {
            if (!is_array($key) || ($key['kty'] ?? '') !== 'RSA' || ($key['alg'] ?? 'RS256') !== 'RS256' || ($key['use'] ?? 'sig') !== 'sig'
                || !is_string($key['kid'] ?? null) || !is_string($key['n'] ?? null) || !is_string($key['e'] ?? null)) {
                continue;
            }
            $n = ltrim((string) IdToken::decode($key['n']), "\0");
            $e = ltrim((string) IdToken::decode($key['e']), "\0");
            if (strlen($n) >= 256 && $e !== '') {
                $out[$key['kid']] = self::pem8($n, $e);
            }
        }
        return $out;
    }

    /** PHP's openssl reads a key as PEM only, so wrap the two numbers the way RFC 8017 and RFC 5280 say. */
    private static function pem8(string $n, string $e): string
    {
        $part = static function (int $tag, string $body): string {
            $size = strlen($body);
            $long = ltrim(pack('N', $size), "\0");
            return chr($tag) . ($size < 128 ? chr($size) : chr(0x80 | strlen($long)) . $long) . $body;
        };
        $number = static fn (string $b): string => $part(0x02, (ord($b[0]) & 0x80 ? "\0" : '') . $b);
        $rsa = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $der = $part(0x30, $rsa . $part(0x03, "\0" . $part(0x30, $number($n) . $number($e))));
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }
}
