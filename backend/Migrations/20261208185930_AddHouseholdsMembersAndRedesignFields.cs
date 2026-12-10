using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HootApi.Migrations
{
    /// <inheritdoc />
    public partial class AddHouseholdsMembersAndRedesignFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsOutlier",
                table: "Purchases",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Note",
                table: "Purchases",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Store",
                table: "Purchases",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Unit",
                table: "Purchases",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Name",
                table: "Plans",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Store",
                table: "Plans",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Aisle",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AssignedToMemberId",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "BaselineDays",
                table: "Items",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "CustomCycleDays",
                table: "Items",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsPaused",
                table: "Items",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "LastPrice",
                table: "Items",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Notes",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PreferredStore",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ProductProfileJson",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ScalesWithHousehold",
                table: "Items",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "SnoozedUntil",
                table: "Items",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "StandardPackUnits",
                table: "Items",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateTable(
                name: "Households",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    ActiveMemberId = table.Column<string>(type: "text", nullable: true),
                    Adults = table.Column<int>(type: "integer", nullable: false),
                    Children = table.Column<int>(type: "integer", nullable: false),
                    LeadTimeBufferDays = table.Column<int>(type: "integer", nullable: false),
                    RestrictedAllergens = table.Column<List<string>>(type: "text[]", nullable: false),
                    DietaryPreferences = table.Column<List<string>>(type: "text[]", nullable: false),
                    AdvancedMode = table.Column<bool>(type: "boolean", nullable: false),
                    RecencyWeight = table.Column<double>(type: "double precision", nullable: false),
                    SeasonalityEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    ConfidenceStrictness = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    AisleOrder = table.Column<List<string>>(type: "text[]", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Households", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "HouseholdMembers",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    HouseholdId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Role = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    AvatarUrl = table.Column<string>(type: "text", nullable: true),
                    AvatarPreset = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    DietaryNote = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HouseholdMembers", x => new { x.HouseholdId, x.Id });
                    table.ForeignKey(
                        name: "FK_HouseholdMembers_Households_HouseholdId",
                        column: x => x.HouseholdId,
                        principalTable: "Households",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HouseholdMembers");

            migrationBuilder.DropTable(
                name: "Households");

            migrationBuilder.DropColumn(
                name: "IsOutlier",
                table: "Purchases");

            migrationBuilder.DropColumn(
                name: "Note",
                table: "Purchases");

            migrationBuilder.DropColumn(
                name: "Store",
                table: "Purchases");

            migrationBuilder.DropColumn(
                name: "Unit",
                table: "Purchases");

            migrationBuilder.DropColumn(
                name: "Name",
                table: "Plans");

            migrationBuilder.DropColumn(
                name: "Store",
                table: "Plans");

            migrationBuilder.DropColumn(
                name: "Aisle",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "AssignedToMemberId",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "BaselineDays",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "CustomCycleDays",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "IsPaused",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "LastPrice",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "Notes",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "PreferredStore",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "ProductProfileJson",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "ScalesWithHousehold",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "SnoozedUntil",
                table: "Items");

            migrationBuilder.DropColumn(
                name: "StandardPackUnits",
                table: "Items");
        }
    }
}
