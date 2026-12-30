-- What the owner chose in the app. NULL until then: the manifest in Drive keeps what it has.
ALTER TABLE classes ADD COLUMN notification_config TEXT;
