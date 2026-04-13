CREATE TABLE IF NOT EXISTS bookings (
  id          VARCHAR(8)                              NOT NULL,
  guest_name  VARCHAR(255)                            NOT NULL,
  check_in    DATE                                    NOT NULL,
  check_out   DATE                                    NOT NULL,
  status      ENUM('booked','confirmed','cancelled')  NOT NULL,
  updated_at  DATETIME(3)                             NOT NULL,
  created_at  DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3),
  synced_at   DATETIME(3)  DEFAULT CURRENT_TIMESTAMP(3)
                           ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS booking_history (
  history_id  BIGINT        NOT NULL AUTO_INCREMENT,
  booking_id  VARCHAR(8)    NOT NULL,
  guest_name  VARCHAR(255)  NOT NULL,
  check_in    DATE          NOT NULL,
  check_out   DATE          NOT NULL,
  status      ENUM('booked','confirmed','cancelled') NOT NULL,
  updated_at  DATETIME(3)   NOT NULL,
  recorded_at DATETIME(3)   DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (history_id),
  INDEX idx_bh_booking_id (booking_id),
  INDEX idx_bh_updated_at (updated_at)
);
