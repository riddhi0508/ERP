<?php
/**
 * seal_table.php
 *
 * Shared by get_seal.php / update_seal.php. Makes sure the `seal_prices`
 * table exists and is seeded, so no manual SQL import is needed (the same
 * statements are also in db_migration_seal_bought.sql if you'd rather run
 * them by hand).
 *
 * Double mechanical seal price by vessel capacity. Rows are grouped by
 * capacity range exactly like stool_prices (e.g. "5 KL/6 KL/7 KL"), and the
 * quotation screen picks the right row from the vessel capacity.
 */

function ensureSealPricesTable(mysqli $conn): void
{
    $conn->query(
        "CREATE TABLE IF NOT EXISTS seal_prices (
            id INT AUTO_INCREMENT PRIMARY KEY,
            capacity VARCHAR(100) NOT NULL,
            price DOUBLE NOT NULL DEFAULT 0,
            UNIQUE KEY uq_seal_capacity (capacity)
        )"
    );

    $count = $conn->query("SELECT COUNT(*) AS c FROM seal_prices");
    $row = $count ? $count->fetch_assoc() : null;
    if ($row && (int) $row['c'] === 0) {
        $conn->query(
            "INSERT INTO seal_prices (capacity, price) VALUES
                ('2 KL', 160000),
                ('3 KL', 170000),
                ('5 KL/6 KL/7 KL', 210000),
                ('8 KL/9 KL/10 KL', 240000)"
        );
    }
}
