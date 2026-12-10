using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HootApi.Migrations
{
    /// <inheritdoc />
    public partial class AddMemberCustomizationAndAttribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "LoggedByMemberId",
                table: "Purchases",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<List<string>>(
                name: "Allergens",
                table: "HouseholdMembers",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'::text[]");

            migrationBuilder.AddColumn<string>(
                name: "DefaultView",
                table: "HouseholdMembers",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PreferredStore",
                table: "HouseholdMembers",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StatusTag",
                table: "HouseholdMembers",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "LoggedByMemberId",
                table: "Purchases");

            migrationBuilder.DropColumn(
                name: "Allergens",
                table: "HouseholdMembers");

            migrationBuilder.DropColumn(
                name: "DefaultView",
                table: "HouseholdMembers");

            migrationBuilder.DropColumn(
                name: "PreferredStore",
                table: "HouseholdMembers");

            migrationBuilder.DropColumn(
                name: "StatusTag",
                table: "HouseholdMembers");
        }
    }
}
