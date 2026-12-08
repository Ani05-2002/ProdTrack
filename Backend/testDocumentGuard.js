
const assert = require("node:assert/strict");

const {
    holdDocumentsForDownload,
    beginDocumentDeletion
} = require("./utils/dailyWorkDocumentGuard");

const testFile = "test-document";

// TEST 1: Protect a downloading document.

const releaseDownload = holdDocumentsForDownload([
    testFile
]);

assert.equal(typeof releaseDownload, "function");

console.log("TEST 1: Download protection - PASS");

// TEST 2: Prevent deletion during download.

assert.equal(
    beginDocumentDeletion(testFile),
    null
);

console.log("TEST 2: Deletion blocked during download - PASS");

// TEST 3: Allow multiple downloads of the same document.

const releaseSecondDownload = holdDocumentsForDownload([
    testFile
]);

assert.equal(typeof releaseSecondDownload, "function");

console.log("TEST 3: Multiple downloads - PASS");

// TEST 4: Keep protection until all downloads finish.

releaseDownload();

assert.equal(
    beginDocumentDeletion(testFile),
    null
);

console.log("TEST 4: Protection maintained - PASS");

// TEST 5: Allow deletion after all downloads finish.

releaseSecondDownload();

const releaseDeletion = beginDocumentDeletion(testFile);

assert.equal(typeof releaseDeletion, "function");

console.log("TEST 5: Deletion allowed after download - PASS");

// TEST 6: Prevent downloads during deletion.

assert.equal(
    holdDocumentsForDownload([testFile]),
    null
);

console.log("TEST 6: Download blocked during deletion - PASS");

// TEST 7: Release deletion protection.

releaseDeletion();

const finalDownload = holdDocumentsForDownload([
    testFile
]);

assert.equal(typeof finalDownload, "function");

finalDownload();

console.log("TEST 7: Protection released - PASS");

console.log("\nALL DOCUMENT GUARD TESTS PASSED");
