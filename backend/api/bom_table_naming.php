<?php
/**
 * bom_table_naming.php
 *
 * Single source of truth for turning (product, design type, variation,
 * capacity) into the actual `anfd_...`-style table names. Used by BOTH
 * upload_anfd_capacity.php (writing BOM rows) and get_bom_template.php
 * (reading them back for the quotation wizard) — previously this logic was
 * duplicated between the upload script and a hardcoded get_anfd_3kl.php,
 * which is exactly how they drifted out of sync in the first place.
 *
 * Table naming: "<product>[_<designtype>]_<variation>_<capacity>", e.g.
 * "anfd_monoblock_gmp_5kl", "rcvd_gmp_2kl" (no design type segment for
 * equipment that doesn't have one, e.g. RCVD/RVPD/Reactor/Tanks).
 *
 * EXCEPTION, for backward compatibility: ANFD · Monoblock · GMP keeps the
 * original flat naming ("anfd_<capacity>", reference "anfd_3kl") that was
 * already in use before Design Type / Variation existed as separate
 * upload-page fields — so tables already uploaded under the old scheme
 * (anfd_3kl, anfd_5kl, ...) keep working with zero migration.
 */

function bom_slug(string $s): string
{
    $s = strtolower(trim($s));
    $s = preg_replace('/[^a-z0-9]+/', '_', $s);
    return trim($s, '_');
}

/**
 * @return array{reference: string, target: string, isLegacy: bool}
 */
function resolveBomTableNames(string $product, string $designType, string $variation, string $capacity): array
{
    $product    = bom_slug($product);
    $designType = bom_slug($designType);
    $variation  = bom_slug($variation);
    $capacity   = preg_replace('/[^a-z0-9_]/', '', strtolower(trim($capacity)));

    $isLegacyAnfdMonoblockGmp = ($product === 'anfd' && $designType === 'monoblock' && $variation === 'gmp');

    if ($isLegacyAnfdMonoblockGmp) {
        return [
            'reference' => 'anfd_3kl',
            'target' => 'anfd_' . $capacity,
            'isLegacy' => true,
        ];
    }

    $keyParts = array_filter([$product, $designType, $variation]);
    $keyPrefix = implode('_', $keyParts);

    return [
        'reference' => $keyPrefix . '_3kl',
        'target' => $keyPrefix . '_' . $capacity,
        'isLegacy' => false,
    ];
}
