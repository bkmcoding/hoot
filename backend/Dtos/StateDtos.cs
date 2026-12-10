using System.Text.Json;

namespace HootApi.Dtos;

public record StatePurchaseDto(
    string Id,
    string Date,
    decimal Quantity,
    string? Unit = null,
    decimal? Price = null,
    string? Store = null,
    bool IsOutlier = false,
    string? Note = null,
    string? LoggedByMemberId = null
);

public record StateItemDto(
    string Id,
    string Name,
    string Category,
    string? Aisle,
    string Unit,
    decimal StandardPackUnits,
    int BaselineDays,
    int? CustomCycleDays,
    bool ScalesWithHousehold,
    bool IsOneTime,
    bool Completed,
    bool IsPaused,
    string? SnoozedUntil,
    List<StatePurchaseDto> Purchases,
    decimal? LastPrice = null,
    string? PreferredStore = null,
    string? AssignedToMemberId = null,
    string? Notes = null,
    JsonElement? ProductProfile = null,
    string? CreatedAt = null,
    string? UpdatedAt = null
);

public record StateMemberDto(
    string Id,
    string Name,
    string Role,
    string? AvatarUrl = null,
    string? AvatarPreset = null,
    string? DietaryNote = null,
    string? PreferredStore = null,
    List<string>? Allergens = null,
    string? StatusTag = null,
    string? DefaultView = null
);

public record StateHouseholdConfigDto(
    string? Name,
    List<StateMemberDto> Members,
    string? ActiveMemberId,
    int Adults,
    int Children,
    int LeadTimeBufferDays,
    List<string> RestrictedAllergens,
    bool AdvancedMode,
    double RecencyWeight,
    bool SeasonalityEnabled,
    string ConfidenceStrictness,
    List<string> AisleOrder,
    List<string>? DietaryPreferences = null
);

public record StateTripBatchDto(
    string Id,
    string Name,
    string TargetDate,
    string? Store,
    List<string> ItemIds,
    string CreatedAt
);

public record HootStateDto(
    int Version,
    string LastUpdated,
    StateHouseholdConfigDto Household,
    List<StateItemDto> Items,
    List<StateTripBatchDto> TripBatches,
    int Revision = 0
);

public record HouseholdSummaryDto(
    Guid Id,
    string Name,
    int MemberCount,
    int ItemCount,
    DateTimeOffset UpdatedAt
);

public record CreateHouseholdRequest(
    string Name,
    List<StateMemberDto>? Members = null
);

public record UpsertMemberRequest(
    string? Id,
    string Name,
    string Role = "adult",
    string? AvatarUrl = null,
    string? AvatarPreset = null,
    string? DietaryNote = null,
    string? PreferredStore = null,
    List<string>? Allergens = null,
    string? StatusTag = null,
    string? DefaultView = null
);
