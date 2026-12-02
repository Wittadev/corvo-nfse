<?php

declare(strict_types=1);

$secret = getenv('CONCEITO_WEBHOOK_SECRET') ?: '';
$rawBody = file_get_contents('php://input') ?: '';
$sigHeader = $_SERVER['HTTP_X_CONCEITO_SIGNATURE'] ?? '';

function verifyWebhookSignature(string $rawBody, string $header, string $secret, int $toleranceSec = 300): bool
{
    if ($header === '' || $secret === '') {
        return false;
    }
    $parts = [];
    foreach (explode(',', $header) as $segment) {
        $kv = explode('=', $segment, 2);
        if (count($kv) === 2) {
            $parts[trim($kv[0])] = trim($kv[1]);
        }
    }
    $timestamp = isset($parts['t']) && ctype_digit($parts['t']) ? (int) $parts['t'] : 0;
    $v1 = strtolower($parts['v1'] ?? '');
    if ($timestamp <= 0 || !preg_match('/^[0-9a-f]{64}$/', $v1)) {
        return false;
    }
    if (abs(time() - $timestamp) > $toleranceSec) {
        return false;
    }
    $expected = hash_hmac('sha256', $timestamp . '.' . $rawBody, $secret);
    return hash_equals($expected, $v1);
}

header('Content-Type: application/json');
if (!verifyWebhookSignature($rawBody, $sigHeader, $secret)) {
    http_response_code(401);
    echo json_encode(['error' => 'invalid_signature']);
    exit;
}

$eventId = $_SERVER['HTTP_X_CONCEITO_EVENT_ID'] ?? null;
$eventType = $_SERVER['HTTP_X_CONCEITO_EVENT_TYPE'] ?? null;

http_response_code(200);
echo json_encode(['received' => true, 'eventId' => $eventId, 'eventType' => $eventType]);
