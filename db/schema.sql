-- Donut Stars database schema

DROP TABLE IF EXISTS users;


-- ROLES
CREATE TABLE roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB;



-- USERS
CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

  role_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,

  -- bcrypt hash of the current refresh token (see lib/auth.ts). Cleared on
  -- logout so a copied/leaked refresh token cookie stops working.
  refresh_token_hash VARCHAR(255) NULL,

  phone VARCHAR(30),

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  -- Soft delete timestamp. If not NULL the user is considered deleted.
  deleted_at TIMESTAMP NULL,

  CONSTRAINT fk_users_role
    FOREIGN KEY (role_id)
    REFERENCES roles(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB;



-- ADDRESSES
CREATE TABLE addresses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

  user_id BIGINT UNSIGNED NOT NULL,

  label VARCHAR(50),
  line1 VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20),
  country VARCHAR(100) NOT NULL,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_addresses_user
    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;



-- PRODUCT CATEGORIES
-- Donuts, Drinks, Boxes
CREATE TABLE categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;



-- PRODUCTS
-- Donuts, drinks and boxes. Boxes have capacity 3/6/12 (NULL otherwise) and no
-- fixed contents: the chosen donuts are stored per order.
CREATE TABLE products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

  category_id INT UNSIGNED NOT NULL,

  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,

  price DECIMAL(10,2) NOT NULL,

  image VARCHAR(255),

  -- If FALSE the product is hidden from the menu but
  -- still exists for historical order records.
  is_active BOOLEAN DEFAULT TRUE,

  -- Optional UI color used by the frontend.
  tint VARCHAR(20) DEFAULT NULL,

  -- NULL = normal product
  -- 3 / 6 / 12 = donut box capacity
  capacity INT DEFAULT NULL,

  KEY idx_products_category (category_id),

  CONSTRAINT fk_products_category
    FOREIGN KEY (category_id)
    REFERENCES categories(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- ORDERS
-- user_id is NULL for guest checkout. The address is snapshotted so old orders
-- stay accurate. Never store full card numbers, expiry or CVV.
CREATE TABLE orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

  user_id BIGINT UNSIGNED NULL,

  status ENUM('preparing','out_for_delivery','completed','cancelled')
    DEFAULT 'preparing',

  payment_status ENUM('pending','paid','failed','refunded')
    DEFAULT 'pending',
  payment_method VARCHAR(50) NULL,
  payment_provider VARCHAR(50) NULL,
  payment_reference VARCHAR(255) NULL,
  payment_last4 VARCHAR(4) NULL,
  payment_meta JSON NULL,

  shipping_name VARCHAR(100) NOT NULL,
  shipping_phone VARCHAR(30) NULL,
  shipping_line1 VARCHAR(255) NOT NULL,
  shipping_city VARCHAR(100) NOT NULL,
  shipping_postal_code VARCHAR(20) NULL,
  shipping_country VARCHAR(100) NOT NULL,

  customer_note TEXT NULL,

  subtotal DECIMAL(10,2) NOT NULL,
  shipping DECIMAL(10,2) NOT NULL,
  total DECIMAL(10,2) NOT NULL,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  paid_at TIMESTAMP NULL,
  shipped_at TIMESTAMP NULL,
  completed_at TIMESTAMP NULL,
  cancelled_at TIMESTAMP NULL,
  ready_at DATETIME NULL,
  delivery_due_at DATETIME NULL,

  CONSTRAINT fk_orders_user
    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- ORDER ITEMS
CREATE TABLE order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  order_id BIGINT UNSIGNED NOT NULL,

  product_id BIGINT UNSIGNED NOT NULL,

  quantity INT NOT NULL DEFAULT 1,

  -- Price snapshot at time of purchase
  unit_price DECIMAL(10,2) NOT NULL,

  PRIMARY KEY (id),

  KEY idx_items_order (order_id),
  KEY idx_items_product (product_id),

  CONSTRAINT fk_items_order
    FOREIGN KEY (order_id)
    REFERENCES orders(id)
    ON DELETE CASCADE,

  CONSTRAINT fk_items_product
    FOREIGN KEY (product_id)
    REFERENCES products(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- ORDER ITEM BOX CONTENTS
-- Donuts chosen for a box line item
CREATE TABLE order_item_box_contents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  order_item_id BIGINT UNSIGNED NOT NULL,

  donut_product_id BIGINT UNSIGNED NOT NULL,

  quantity INT NOT NULL DEFAULT 1,

  PRIMARY KEY (id),

  KEY idx_oibc_item (order_item_id),
  KEY idx_oibc_donut (donut_product_id),

  CONSTRAINT fk_oibc_item
    FOREIGN KEY (order_item_id)
    REFERENCES order_items(id)
    ON DELETE CASCADE,

  CONSTRAINT fk_oibc_donut
    FOREIGN KEY (donut_product_id)
    REFERENCES products(id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- SESSIONS
-- Optional server-side session store
CREATE TABLE sessions (
  id VARCHAR(255) NOT NULL,

  user_id BIGINT UNSIGNED NOT NULL,

  expires_at DATETIME NOT NULL,

  data JSON DEFAULT NULL,

  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (id),

  KEY idx_sessions_user (user_id),

  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- PASSWORD RESETS
CREATE TABLE password_resets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,

  user_id BIGINT UNSIGNED NOT NULL,

  token VARCHAR(255) NOT NULL,

  expires_at DATETIME NOT NULL,

  used TINYINT(1) NOT NULL DEFAULT 0,

  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (id),

  KEY idx_pr_user (user_id),

  CONSTRAINT fk_pr_user
    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- TAGS
-- Product badges (fruit, bestseller, ...), separate from categories
CREATE TABLE tags (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(50) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_tags_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;



-- PRODUCT_TAGS
CREATE TABLE product_tags (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  tag_id INT UNSIGNED NOT NULL,

  PRIMARY KEY (id),

  KEY idx_product_tags_product (product_id),
  KEY idx_product_tags_tag (tag_id),

  UNIQUE KEY uk_product_tag (product_id, tag_id),

  CONSTRAINT fk_product_tags_product
    FOREIGN KEY (product_id)
    REFERENCES products(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,

  CONSTRAINT fk_product_tags_tag
    FOREIGN KEY (tag_id)
    REFERENCES tags(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;