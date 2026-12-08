
const activeDownloads = new Map();

const activeDeletions = new Set();

// ======================================================
// PROTECT DOCUMENTS DURING DOWNLOAD
// ======================================================

const holdDocumentsForDownload = (storedNames) => {

    const names = [...new Set(storedNames)];

    // Do not start downloading files being deleted.

    if (
        names.some(name => activeDeletions.has(name))
    ) {

        return null;

    }

    for (const name of names) {

        const count =
            activeDownloads.get(name) || 0;

        activeDownloads.set(
            name,
            count + 1
        );

    }

    let released = false;

    // Return a function to release protection
    // when the download finishes or fails.

    return () => {

        if (released) return;

        released = true;

        for (const name of names) {

            const remaining =
                (activeDownloads.get(name) || 1) - 1;

            if (remaining <= 0) {

                activeDownloads.delete(name);

            } else {

                activeDownloads.set(
                    name,
                    remaining
                );

            }

        }

    };

};

// ======================================================
// CHECK WHETHER A DOCUMENT CAN BE DELETED
// ======================================================

const beginDocumentDeletion = (storedName) => {

    if (
        activeDownloads.has(storedName) ||
        activeDeletions.has(storedName)
    ) {

        return null;

    }

    activeDeletions.add(storedName);

    let released = false;

    return () => {

        if (released) return;

        released = true;

        activeDeletions.delete(storedName);

    };

};

// ======================================================
// EXPORTS
// ======================================================

module.exports = {

    holdDocumentsForDownload,

    beginDocumentDeletion

};
