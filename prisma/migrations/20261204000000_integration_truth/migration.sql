-- Audit F-08: integration rows were created on read with status "sandbox" and invented settings
-- (project "cofounder-sandbox", URLs on cofounder.example, fake Postiz channels). Nothing stood behind them.
-- Reset them to "not connected" with empty settings; the mode is now derived from stored credentials.
UPDATE "Integration"
SET "status" = 'not_connected',
    "mode" = 'off',
    "configJson" = '{}',
    "displayName" = NULL,
    "errorMessage" = NULL
WHERE "externalId" LIKE 'sandbox-%'
  AND NOT EXISTS (SELECT 1 FROM "Secret" s WHERE s."integrationId" = "Integration"."id");

-- Providers no tool uses.
DELETE FROM "Integration" WHERE "provider" IN ('domain', 'datadog');

-- Legacy fake events (fabricated channel connections and env pushes).
DELETE FROM "IntegrationEvent" WHERE "eventType" IN ('postiz.channel.connected', 'secret.pushed');
