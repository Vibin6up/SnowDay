<?php
/* The classes that export and delete children's data. Used by the scripts, and by the one web call that deletes a class
   (src/Classes/ClassCalls.php), so that both delete in the same way. */
declare(strict_types=1);

foreach (['Deletions', 'TakenBack', 'Exports', 'ClassData', 'ChildData', 'Nightly'] as $sd_file) {
    require_once __DIR__ . "/$sd_file.php";
}
unset($sd_file);
