/*
  Warnings:

  - A unique constraint covering the columns `[userId,clientId]` on the table `Task` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "clientId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Task_userId_clientId_key" ON "Task"("userId", "clientId");
