using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TravelSaas.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddBookingPassengersAndPlaces : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DateOfBirth",
                table: "TripMembers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DropAddress",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "DropLat",
                table: "BookingRequests",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "DropLng",
                table: "BookingRequests",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DropLocation",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DropPlaceId",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DropPlaceName",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PickupAddress",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "PickupLat",
                table: "BookingRequests",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "PickupLng",
                table: "BookingRequests",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PickupPlaceId",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PickupPlaceName",
                table: "BookingRequests",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "BookingRequestPassengers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    BookingRequestId = table.Column<Guid>(type: "uuid", nullable: false),
                    FullName = table.Column<string>(type: "text", nullable: false),
                    DateOfBirth = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    FoodPreference = table.Column<string>(type: "text", nullable: false),
                    PricingTier = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BookingRequestPassengers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BookingRequestPassengers_BookingRequests_BookingRequestId",
                        column: x => x.BookingRequestId,
                        principalTable: "BookingRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BookingRequestPassengers_BookingRequestId",
                table: "BookingRequestPassengers",
                column: "BookingRequestId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BookingRequestPassengers");

            migrationBuilder.DropColumn(
                name: "DateOfBirth",
                table: "TripMembers");

            migrationBuilder.DropColumn(
                name: "DropAddress",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "DropLat",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "DropLng",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "DropLocation",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "DropPlaceId",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "DropPlaceName",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "PickupAddress",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "PickupLat",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "PickupLng",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "PickupPlaceId",
                table: "BookingRequests");

            migrationBuilder.DropColumn(
                name: "PickupPlaceName",
                table: "BookingRequests");
        }
    }
}
