declare namespace App {
  interface Locals {
    /** Set by middleware on /admin* and /api/admin/* once Access is verified. */
    adminEmail?: string;
  }
}
