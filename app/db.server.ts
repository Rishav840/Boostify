import { PrismaClient } from "@prisma/client";

declare global {
  // Reused across dev-server reloads so each reload doesn't open a new connection
  // eslint-disable-next-line no-var -- a global declaration has to be a var
  var prismaGlobal: PrismaClient | undefined;
}

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

export default prisma;
