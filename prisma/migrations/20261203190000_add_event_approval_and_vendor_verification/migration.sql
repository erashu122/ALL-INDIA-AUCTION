ALTER TABLE "Auction"
ADD COLUMN "gmbApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "vendorDocumentRequired" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "VendorVerificationDocument" (
    "participationId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contents" BYTEA NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    CONSTRAINT "VendorVerificationDocument_pkey" PRIMARY KEY ("participationId"),
    CONSTRAINT "VendorVerificationDocument_participationId_fkey"
        FOREIGN KEY ("participationId") REFERENCES "VendorParticipation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

UPDATE "Auction"
SET "emdRequired" = false, "emdAmount" = NULL, "emdCurrency" = NULL, "securityDepositRequirement" = NULL
WHERE "type" = 'REVERSE' AND "status" = 'DRAFT';
