-- 환불 요청 판정(열어 봤는지)을 이번에 기록하기 시작했다. 그 전에 결제된 콘텐츠 주문은 열람 여부를 알 수 없으므로 열어 본 것으로 둔다.
-- 질문권 팩은 열람이 아니라 남은 유상 질문권으로 판정하므로 건드리지 않는다.
UPDATE `orders` SET `metadata` = json_set(coalesce(`metadata`, '{}'), '$.openedAt', coalesce(`paid_at`, `created_at`))
WHERE `status` = 'paid' AND json_extract(coalesce(`metadata`, '{}'), '$.openedAt') IS NULL
  AND `product_id` NOT IN (SELECT `id` FROM `products` WHERE `type` = 'credit_pack');
