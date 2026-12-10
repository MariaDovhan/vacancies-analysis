-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "local";

-- CreateTable
CREATE TABLE "Source" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "feedUrl" TEXT NOT NULL,
    "format" TEXT NOT NULL,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Profession" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Profession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Experience" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Currency" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "Currency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentType" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "EmploymentType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationFormat" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "LocationFormat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Requirement" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,

    CONSTRAINT "Requirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementAlias" (
    "id" SERIAL NOT NULL,
    "requirementId" INTEGER NOT NULL,
    "alias" TEXT NOT NULL,

    CONSTRAINT "RequirementAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vacancy" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "professionId" INTEGER NOT NULL,
    "experienceId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "employmentTypeId" INTEGER,
    "locationFormatId" INTEGER,
    "englishLevel" TEXT,
    "country" TEXT,
    "city" TEXT,
    "minSalary" DOUBLE PRECISION,
    "maxSalary" DOUBLE PRECISION,
    "currencyId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vacancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VacancySourceRecord" (
    "id" SERIAL NOT NULL,
    "vacancyId" INTEGER,
    "sourceId" INTEGER NOT NULL,
    "externalId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "sourceTitle" TEXT NOT NULL,
    "sourceDescription" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VacancySourceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VacancyRequirement" (
    "vacancyId" INTEGER NOT NULL,
    "requirementId" INTEGER NOT NULL,

    CONSTRAINT "VacancyRequirement_pkey" PRIMARY KEY ("vacancyId","requirementId")
);

-- CreateTable
CREATE TABLE "MarketProfile" (
    "id" SERIAL NOT NULL,
    "professionId" INTEGER NOT NULL,
    "experienceId" INTEGER NOT NULL,
    "vacancyCount" INTEGER NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketProfileRequirement" (
    "marketProfileId" INTEGER NOT NULL,
    "requirementId" INTEGER NOT NULL,
    "vacancyCount" INTEGER NOT NULL,
    "frequency" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "MarketProfileRequirement_pkey" PRIMARY KEY ("marketProfileId","requirementId")
);

-- CreateTable
CREATE TABLE "AnalyticsSnapshot" (
    "id" SERIAL NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsMetric" (
    "id" SERIAL NOT NULL,
    "snapshotId" INTEGER NOT NULL,
    "metricType" TEXT NOT NULL,
    "featureType" TEXT NOT NULL,
    "featureName" TEXT NOT NULL,
    "featureValue" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AnalyticsMetric_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Source_name_key" ON "Source"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Company_name_key" ON "Company"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Profession_name_key" ON "Profession"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Experience_name_key" ON "Experience"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Currency_code_key" ON "Currency"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentType_code_key" ON "EmploymentType"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LocationFormat_code_key" ON "LocationFormat"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_name_key" ON "Requirement"("name");

-- CreateIndex
CREATE UNIQUE INDEX "RequirementAlias_alias_key" ON "RequirementAlias"("alias");

-- CreateIndex
CREATE INDEX "RequirementAlias_requirementId_idx" ON "RequirementAlias"("requirementId");

-- CreateIndex
CREATE INDEX "Vacancy_professionId_experienceId_idx" ON "Vacancy"("professionId", "experienceId");

-- CreateIndex
CREATE INDEX "VacancySourceRecord_createdAt_idx" ON "VacancySourceRecord"("createdAt");

-- CreateIndex
CREATE INDEX "VacancySourceRecord_lastSeenAt_idx" ON "VacancySourceRecord"("lastSeenAt");

-- CreateIndex
CREATE INDEX "VacancySourceRecord_vacancyId_idx" ON "VacancySourceRecord"("vacancyId");

-- CreateIndex
CREATE UNIQUE INDEX "VacancySourceRecord_sourceId_externalId_key" ON "VacancySourceRecord"("sourceId", "externalId");

-- CreateIndex
CREATE INDEX "MarketProfile_professionId_experienceId_calculatedAt_idx" ON "MarketProfile"("professionId", "experienceId", "calculatedAt");

-- CreateIndex
CREATE INDEX "AnalyticsSnapshot_calculatedAt_idx" ON "AnalyticsSnapshot"("calculatedAt");

-- CreateIndex
CREATE INDEX "AnalyticsMetric_snapshotId_idx" ON "AnalyticsMetric"("snapshotId");

-- AddForeignKey
ALTER TABLE "RequirementAlias" ADD CONSTRAINT "RequirementAlias_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_professionId_fkey" FOREIGN KEY ("professionId") REFERENCES "Profession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_employmentTypeId_fkey" FOREIGN KEY ("employmentTypeId") REFERENCES "EmploymentType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_locationFormatId_fkey" FOREIGN KEY ("locationFormatId") REFERENCES "LocationFormat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacancy" ADD CONSTRAINT "Vacancy_currencyId_fkey" FOREIGN KEY ("currencyId") REFERENCES "Currency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VacancySourceRecord" ADD CONSTRAINT "VacancySourceRecord_vacancyId_fkey" FOREIGN KEY ("vacancyId") REFERENCES "Vacancy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VacancySourceRecord" ADD CONSTRAINT "VacancySourceRecord_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VacancyRequirement" ADD CONSTRAINT "VacancyRequirement_vacancyId_fkey" FOREIGN KEY ("vacancyId") REFERENCES "Vacancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VacancyRequirement" ADD CONSTRAINT "VacancyRequirement_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProfile" ADD CONSTRAINT "MarketProfile_professionId_fkey" FOREIGN KEY ("professionId") REFERENCES "Profession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProfile" ADD CONSTRAINT "MarketProfile_experienceId_fkey" FOREIGN KEY ("experienceId") REFERENCES "Experience"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProfileRequirement" ADD CONSTRAINT "MarketProfileRequirement_marketProfileId_fkey" FOREIGN KEY ("marketProfileId") REFERENCES "MarketProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProfileRequirement" ADD CONSTRAINT "MarketProfileRequirement_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsMetric" ADD CONSTRAINT "AnalyticsMetric_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "AnalyticsSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
