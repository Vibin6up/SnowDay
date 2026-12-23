<?php
/* The ten skills of the question level "K" (D85, D97): spoken questions with picture answers. They are asked only of a child whose
   level in that subject is K, and never at another level. The ids are the game's SD.Q.PIC_SKILLS, the codes those of
   js/skills/pictures.js (Indiana 2023, kindergarten). They stand here and not in server/catalog.json because that file is read
   out of the page as it opens, and the page does not load these skills then. tests/settings compares the two sides.
   id, subject, name for the teacher, strand, standard code */
declare(strict_types=1);

return [
    ['m0_count', 'math', 'Counting to 20', 'Number Sense', 'K.NS.3'],
    ['m0_number', 'math', 'Find the number', 'Number Sense', 'K.NS.2'],
    ['m0_next', 'math', 'What comes next', 'Number Sense', 'K.NS.1'],
    ['m0_compare', 'math', 'More and fewer', 'Number Sense', 'K.NS.5'],
    ['m0_shapes', 'math', 'Shapes', 'Geometry', 'K.G.1'],
    ['m0_add', 'math', 'Adding within 5', 'Computation & Algebraic Thinking', 'K.CA.1'],
    ['m0_sub', 'math', 'Taking away within 5', 'Computation & Algebraic Thinking', 'K.CA.1'],
    ['e0_letters', 'ela', 'Letter names', 'Reading Foundations: Phonics', 'K.RF.3'],
    ['e0_first', 'ela', 'First sounds in words', 'Reading Foundations: Phonological Awareness', 'K.RF.6'],
    ['e0_sounds', 'ela', 'Letter sounds', 'Reading Foundations: Phonics', 'K.RF.7'],
];
