-- AlterTable
ALTER TABLE "AuctionItem" ADD COLUMN     "bidStepAmount" DECIMAL(18,2),
ADD COLUMN     "gstApplicable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "gstRate" DECIMAL(5,2);
