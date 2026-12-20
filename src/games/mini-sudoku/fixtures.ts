/**
 * Test fixtures shared by the rules, generator and component tests. Not
 * imported by the game itself.
 */

/**
 * The design doc's reference puzzle: a fixed puzzle known to have exactly one
 * solution, which every test case on that page is built on. `.` is an empty
 * cell, numbered across each row from the top left.
 */
export const REFERENCE = '62.....1.26.264.3...1..2.4.....5.423'

/** Its one solution, as the doc's "one cell left" case completes it. */
export const REFERENCE_SOLUTION = '625314413265264531531642342156156423'
