-- Contraintes de la phase 5 (pharmacie) que Prisma ne sait pas exprimer.

ALTER TABLE "pharmacies"
  ADD CONSTRAINT "pharmacies_name_check" CHECK (length(btrim("name")) BETWEEN 2 AND 120),
  ADD CONSTRAINT "pharmacies_validity_check" CHECK ("quote_validity_hours" BETWEEN 1 AND 168);

ALTER TABLE "pharmacy_hours"
  ADD CONSTRAINT "pharmacy_hours_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "pharmacy_hours_range_check" CHECK (
    "opens_min" >= 0 AND "closes_min" <= 1440 AND "opens_min" < "closes_min"
  );

ALTER TABLE "pharmacy_duties"
  ADD CONSTRAINT "pharmacy_duties_range_check" CHECK ("from_date" <= "to_date");

ALTER TABLE "stock_items"
  ADD CONSTRAINT "stock_items_name_check" CHECK (length(btrim("name")) BETWEEN 2 AND 120),
  ADD CONSTRAINT "stock_items_price_check" CHECK ("unit_price_xaf" BETWEEN 0 AND 10000000),
  ADD CONSTRAINT "stock_items_quantities_check" CHECK (
    "on_hand" >= 0 AND "on_hand" <= 1000000 AND "reserved" >= 0 AND "reserved" <= "on_hand"
  );

ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_delta_check" CHECK ("delta" <> 0);

-- Une commande ne peut être payable (ni au-delà) que si le pharmacien a validé l'ordonnance.
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_validated_before_payment_check" CHECK (
    "status" NOT IN ('AWAITING_PAYMENT','PAID','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED','PICKED_UP','DELIVERY_FAILED','REFUNDED')
    OR "prescription_validated_at" IS NOT NULL
  ),
  ADD CONSTRAINT "orders_refusal_reason_check" CHECK (
    "status" <> 'REFUSED' OR ("refusal_reason" IS NOT NULL AND length(btrim("refusal_reason")) > 0)
  ),
  ADD CONSTRAINT "orders_submitted_check" CHECK ("status" IN ('DRAFT','CANCELLED') OR "submitted_at" IS NOT NULL),
  ADD CONSTRAINT "orders_note_check" CHECK ("patient_note" IS NULL OR length("patient_note") <= 500);

ALTER TABLE "order_images"
  ADD CONSTRAINT "order_images_position_check" CHECK ("position" BETWEEN 0 AND 3),
  ADD CONSTRAINT "order_images_size_check" CHECK ("size_bytes" > 0);

ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_total_check" CHECK ("total_xaf" BETWEEN 0 AND 100000000),
  ADD CONSTRAINT "quotes_version_check" CHECK ("version" >= 1);

-- Un seul devis « vivant » par commande.
CREATE UNIQUE INDEX "quotes_one_live_per_order" ON "quotes" ("order_id") WHERE "status" IN ('SENT','ACCEPTED');

ALTER TABLE "quote_lines"
  ADD CONSTRAINT "quote_lines_quantity_check" CHECK ("quantity" BETWEEN 1 AND 999),
  ADD CONSTRAINT "quote_lines_price_check" CHECK ("unit_price_xaf" BETWEEN 0 AND 10000000),
  ADD CONSTRAINT "quote_lines_total_check" CHECK ("line_total_xaf" = "quantity" * "unit_price_xaf"),
  ADD CONSTRAINT "quote_lines_equivalent_check" CHECK ("kind" <> 'EQUIVALENT' OR "substitute_for" IS NOT NULL);

-- Historique des états : ajout seul.
CREATE OR REPLACE FUNCTION order_events_no_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'order_events est en ajout seul';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "order_events_no_update"
  BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION order_events_no_update();
