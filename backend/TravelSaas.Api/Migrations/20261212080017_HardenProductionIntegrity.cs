using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TravelSaas.Api.Migrations
{
    /// <inheritdoc />
    public partial class HardenProductionIntegrity : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                WITH duplicate_slugs AS (
                    SELECT "PublicSlug"
                    FROM "Trips"
                    WHERE "PublicSlug" IS NOT NULL
                    GROUP BY "PublicSlug"
                    HAVING COUNT(*) > 1
                )
                UPDATE "Trips" AS t
                SET "PublicSlug" =
                    t."PublicSlug" || '-' ||
                    substr(replace(t."TenantId"::text, '-', ''), 1, 8) || '-' ||
                    substr(replace(t."Id"::text, '-', ''), 1, 6)
                FROM duplicate_slugs d
                WHERE t."PublicSlug" = d."PublicSlug";
                """);

            migrationBuilder.Sql(
                """
                UPDATE "Trips"
                SET "BookedSeats" = "TotalSeats"
                WHERE "IsUnlimitedSeats" = FALSE
                  AND "BookedSeats" > "TotalSeats";
                """);

            migrationBuilder.DropIndex(
                name: "IX_Trips_PublicSlug",
                table: "Trips");

            migrationBuilder.CreateIndex(
                name: "IX_Trips_PublicSlug",
                table: "Trips",
                column: "PublicSlug",
                unique: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Trips_BookedSeatsCapacity",
                table: "Trips",
                sql: "\"IsUnlimitedSeats\" OR (\"BookedSeats\" >= 0 AND \"BookedSeats\" <= \"TotalSeats\")");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Trips_PublicSlug",
                table: "Trips");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Trips_BookedSeatsCapacity",
                table: "Trips");

            migrationBuilder.CreateIndex(
                name: "IX_Trips_PublicSlug",
                table: "Trips",
                column: "PublicSlug");
        }
    }
}
