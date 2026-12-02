-- Preserve existing links. New links can reference an inquiry before it becomes a reservation.
ALTER TABLE payment_links ADD COLUMN inquiry_ref TEXT;
ALTER TABLE payment_links ADD COLUMN inquiry_snapshot TEXT;
