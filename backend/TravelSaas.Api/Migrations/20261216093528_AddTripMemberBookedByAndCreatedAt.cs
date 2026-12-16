using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TravelSaas.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddTripMemberBookedByAndCreatedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BookedBy",
                table: "TripMembers",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "CreatedAt",
                table: "TripMembers",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BookedBy",
                table: "TripMembers");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "TripMembers");
        }
    }
}
