-- Existing cancelled orders may predate reason collection.
ALTER TABLE public.orders
  ADD COLUMN cancelled_by text,
  ADD COLUMN cancellation_reason text,
  ADD CONSTRAINT orders_cancellation_details CHECK (
    (cancelled_by IS NULL AND cancellation_reason IS NULL)
    OR ("orderStatus" = 'cancelled' AND cancelled_by IS NOT NULL
      AND cancelled_by IN ('customer', 'restaurant')
      AND cancellation_reason IS NOT NULL
      AND char_length(btrim(cancellation_reason)) BETWEEN 1 AND 300)
  );
