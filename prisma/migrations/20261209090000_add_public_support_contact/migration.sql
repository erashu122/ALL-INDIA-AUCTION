CREATE TABLE "PublicSupportContact" (
    "id" INTEGER NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    CONSTRAINT "PublicSupportContact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PublicSupportContact_singleton" CHECK ("id" = 1)
);
