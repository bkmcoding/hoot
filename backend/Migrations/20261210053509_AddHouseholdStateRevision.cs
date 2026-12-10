using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HootApi.Migrations
{
    /// <inheritdoc />
    public partial class AddHouseholdStateRevision : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Households",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Households");
        }
    }
}
