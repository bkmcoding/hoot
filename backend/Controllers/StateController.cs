using System.Text.Json;
using HootApi.Data;
using HootApi.Dtos;
using HootApi.Middleware;
using HootApi.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Controllers;

/// <summary>
/// Full-state synchronization endpoint for the redesigned React frontend.
/// Persists household config, member profiles, items, purchases, and trip batches in PostgreSQL.
/// </summary>
[ApiController]
[Route("api/state")]
public class StateController : ControllerBase
{
    private readonly HootDbContext _db;

    public StateController(HootDbContext db)
    {
        _db = db;
    }

    private Guid GetHouseholdId()
    {
        return (Guid)HttpContext.Items[HouseholdContextMiddleware.ContextItemKey]!;
    }

    [HttpGet]
    public async Task<ActionResult<HootStateDto>> GetState()
    {
        var householdId = GetHouseholdId();
        var dto = await BuildStateAsync(householdId);
        if (dto == null)
        {
            return NotFound(new { error = "Household not initialized." });
        }

        return Ok(dto);
    }

    private async Task<HootStateDto?> BuildStateAsync(Guid householdId)
    {
        var household = await _db.Households
            .Include(h => h.Members)
            .FirstOrDefaultAsync(h => h.Id == householdId);

        if (household == null)
        {
            return null;
        }

        var items = await _db.Items
            .Where(i => i.HouseholdId == householdId)
            .Include(i => i.Purchases)
            .OrderBy(i => i.Name)
            .ToListAsync();

        var plans = await _db.Plans
            .Where(p => p.HouseholdId == householdId && !p.Completed)
            .OrderBy(p => p.TargetDate)
            .ToListAsync();

        var dto = new HootStateDto(
            Version: 1,
            LastUpdated: household.UpdatedAt.ToString("O"),
            Household: new StateHouseholdConfigDto(
                Name: household.Name,
                Members: household.Members
                    .OrderBy(m => m.CreatedAt)
                    .Select(m => new StateMemberDto(
                        m.Id,
                        m.Name,
                        m.Role,
                        m.AvatarUrl,
                        m.AvatarPreset,
                        m.DietaryNote,
                        m.PreferredStore,
                        m.Allergens,
                        m.StatusTag,
                        m.DefaultView
                    ))
                    .ToList(),
                ActiveMemberId: household.ActiveMemberId,
                Adults: household.Adults,
                Children: household.Children,
                LeadTimeBufferDays: household.LeadTimeBufferDays,
                RestrictedAllergens: household.RestrictedAllergens ?? new(),
                AdvancedMode: household.AdvancedMode,
                RecencyWeight: household.RecencyWeight,
                SeasonalityEnabled: household.SeasonalityEnabled,
                ConfidenceStrictness: household.ConfidenceStrictness,
                AisleOrder: household.AisleOrder ?? new(),
                DietaryPreferences: household.DietaryPreferences ?? new()
            ),
            Items: items.Select(MapItemToDto).ToList(),
            TripBatches: plans.Select(p => new StateTripBatchDto(
                p.Id,
                p.Name,
                p.TargetDate.ToString("yyyy-MM-dd"),
                p.Store,
                p.SelectedItemIds ?? new(),
                p.CreatedAt.ToString("O")
            )).ToList(),
            Revision: household.Revision
        );

        return dto;
    }

    [HttpPut]
    public async Task<ActionResult<HootStateDto>> PutState([FromBody] HootStateDto request)
    {
        var householdId = GetHouseholdId();
        var now = DateTimeOffset.UtcNow;

        // 1. Upsert Household
        var household = await _db.Households
            .FirstOrDefaultAsync(h => h.Id == householdId);
        var currentRevision = household?.Revision ?? 0;

        // Reject a write that started from an older copy. The caller gets the
        // current state back so it can merge instead of overwriting it.
        if (request.Revision != currentRevision)
        {
            var current = await BuildStateAsync(householdId);
            if (current == null)
            {
                return Conflict(new { error = "Household state changed. Reload and try again." });
            }

            return Conflict(current);
        }

        if (household == null)
        {
            household = new Household
            {
                Id = householdId,
                CreatedAt = now,
            };
            _db.Households.Add(household);
        }

        household.Name = string.IsNullOrWhiteSpace(request.Household.Name)
            ? (string.IsNullOrWhiteSpace(household.Name) ? "My Household" : household.Name)
            : request.Household.Name.Trim();
        household.ActiveMemberId = request.Household.ActiveMemberId;
        household.Adults = request.Household.Adults;
        household.Children = request.Household.Children;
        household.LeadTimeBufferDays = request.Household.LeadTimeBufferDays;
        household.RestrictedAllergens = request.Household.RestrictedAllergens ?? new();
        household.DietaryPreferences = request.Household.DietaryPreferences ?? new();
        household.AdvancedMode = request.Household.AdvancedMode;
        household.RecencyWeight = request.Household.RecencyWeight;
        household.SeasonalityEnabled = request.Household.SeasonalityEnabled;
        household.ConfidenceStrictness = string.IsNullOrWhiteSpace(request.Household.ConfidenceStrictness)
            ? "balanced"
            : request.Household.ConfidenceStrictness;
        household.AisleOrder = request.Household.AisleOrder ?? new();
        household.Revision = currentRevision + 1;
        household.UpdatedAt = now;

        // 2. Sync Members (soft-delete omitted members)
        var existingMembers = await _db.HouseholdMembers
            .IgnoreQueryFilters()
            .Where(m => m.HouseholdId == householdId)
            .ToDictionaryAsync(m => m.Id);

        var incomingMemberIds = new HashSet<string>();
        foreach (var memberDto in request.Household.Members ?? new())
        {
            if (string.IsNullOrWhiteSpace(memberDto.Id)) continue;
            incomingMemberIds.Add(memberDto.Id);

            if (existingMembers.TryGetValue(memberDto.Id, out var existing))
            {
                existing.Name = memberDto.Name;
                existing.Role = memberDto.Role;
                existing.AvatarUrl = memberDto.AvatarUrl;
                existing.AvatarPreset = memberDto.AvatarPreset;
                existing.DietaryNote = memberDto.DietaryNote;
                existing.PreferredStore = memberDto.PreferredStore;
                existing.Allergens = memberDto.Allergens ?? new();
                existing.StatusTag = memberDto.StatusTag;
                existing.DefaultView = memberDto.DefaultView;
                existing.IsDeleted = false;
                existing.UpdatedAt = now;
            }
            else
            {
                _db.HouseholdMembers.Add(new HouseholdMember
                {
                    Id = memberDto.Id,
                    HouseholdId = householdId,
                    Name = memberDto.Name,
                    Role = memberDto.Role,
                    AvatarUrl = memberDto.AvatarUrl,
                    AvatarPreset = memberDto.AvatarPreset,
                    DietaryNote = memberDto.DietaryNote,
                    PreferredStore = memberDto.PreferredStore,
                    Allergens = memberDto.Allergens ?? new(),
                    StatusTag = memberDto.StatusTag,
                    DefaultView = memberDto.DefaultView,
                    CreatedAt = now,
                    UpdatedAt = now,
                    IsDeleted = false,
                });
            }
        }

        foreach (var member in existingMembers.Values)
        {
            if (!incomingMemberIds.Contains(member.Id) && !member.IsDeleted)
            {
                member.IsDeleted = true;
                member.UpdatedAt = now;
            }
        }

        // 3. Sync Items & Purchases (soft-delete omitted items/purchases)
        var existingItems = await _db.Items
            .IgnoreQueryFilters()
            .Where(i => i.HouseholdId == householdId)
            .ToDictionaryAsync(i => i.Id);

        var existingPurchases = await _db.Purchases
            .IgnoreQueryFilters()
            .Where(p => p.HouseholdId == householdId)
            .ToDictionaryAsync(p => p.Id);

        var incomingItemIds = new HashSet<string>();
        var incomingPurchaseIds = new HashSet<string>();

        foreach (var itemDto in request.Items ?? new())
        {
            if (string.IsNullOrWhiteSpace(itemDto.Id)) continue;
            incomingItemIds.Add(itemDto.Id);

            var profileJson = itemDto.ProductProfile.HasValue &&
                itemDto.ProductProfile.Value.ValueKind != JsonValueKind.Null &&
                itemDto.ProductProfile.Value.ValueKind != JsonValueKind.Undefined
                ? itemDto.ProductProfile.Value.GetRawText()
                : null;

            if (existingItems.TryGetValue(itemDto.Id, out var item))
            {
                item.Name = itemDto.Name;
                item.Category = itemDto.Category;
                item.Aisle = itemDto.Aisle;
                item.Unit = itemDto.Unit ?? string.Empty;
                item.StandardPackUnits = itemDto.StandardPackUnits;
                item.BaselineDays = itemDto.BaselineDays;
                item.ReorderThresholdDays = itemDto.CustomCycleDays ?? itemDto.BaselineDays;
                item.CustomCycleDays = itemDto.CustomCycleDays;
                item.ScalesWithHousehold = itemDto.ScalesWithHousehold;
                item.IsOneTime = itemDto.IsOneTime;
                item.Completed = itemDto.Completed;
                item.IsPaused = itemDto.IsPaused;
                item.SnoozedUntil = itemDto.SnoozedUntil;
                item.LastPrice = itemDto.LastPrice;
                item.PreferredStore = itemDto.PreferredStore;
                item.AssignedToMemberId = itemDto.AssignedToMemberId;
                item.Notes = itemDto.Notes;
                item.ProductProfileJson = profileJson;
                item.IsDeleted = false;
                item.UpdatedAt = now;
            }
            else
            {
                _db.Items.Add(new Item
                {
                    Id = itemDto.Id,
                    HouseholdId = householdId,
                    Name = itemDto.Name,
                    Category = itemDto.Category,
                    Aisle = itemDto.Aisle,
                    Unit = itemDto.Unit ?? string.Empty,
                    StandardPackUnits = itemDto.StandardPackUnits,
                    BaselineDays = itemDto.BaselineDays,
                    ReorderThresholdDays = itemDto.CustomCycleDays ?? itemDto.BaselineDays,
                    CustomCycleDays = itemDto.CustomCycleDays,
                    ScalesWithHousehold = itemDto.ScalesWithHousehold,
                    IsOneTime = itemDto.IsOneTime,
                    Completed = itemDto.Completed,
                    IsPaused = itemDto.IsPaused,
                    SnoozedUntil = itemDto.SnoozedUntil,
                    LastPrice = itemDto.LastPrice,
                    PreferredStore = itemDto.PreferredStore,
                    AssignedToMemberId = itemDto.AssignedToMemberId,
                    Notes = itemDto.Notes,
                    ProductProfileJson = profileJson,
                    CreatedAt = DateTimeOffset.TryParse(itemDto.CreatedAt, out var cAt) ? cAt.ToUniversalTime() : now,
                    UpdatedAt = now,
                    IsDeleted = false,
                });
            }

            foreach (var pDto in itemDto.Purchases ?? new())
            {
                if (string.IsNullOrWhiteSpace(pDto.Id)) continue;
                incomingPurchaseIds.Add(pDto.Id);

                var parsedDate = DateOnly.TryParse(pDto.Date, out var d)
                    ? d
                    : DateOnly.FromDateTime(DateTime.UtcNow);

                if (existingPurchases.TryGetValue(pDto.Id, out var purchase))
                {
                    purchase.ItemId = itemDto.Id;
                    purchase.Date = parsedDate;
                    purchase.Quantity = pDto.Quantity;
                    purchase.Price = pDto.Price ?? 0;
                    purchase.Unit = pDto.Unit;
                    purchase.Store = pDto.Store;
                    purchase.IsOutlier = pDto.IsOutlier;
                    purchase.Note = pDto.Note;
                    purchase.LoggedByMemberId = pDto.LoggedByMemberId;
                    purchase.IsDeleted = false;
                    purchase.UpdatedAt = now;
                }
                else
                {
                    _db.Purchases.Add(new Purchase
                    {
                        Id = pDto.Id,
                        ItemId = itemDto.Id,
                        HouseholdId = householdId,
                        Date = parsedDate,
                        Quantity = pDto.Quantity,
                        Price = pDto.Price ?? 0,
                        Unit = pDto.Unit,
                        Store = pDto.Store,
                        IsOutlier = pDto.IsOutlier,
                        Note = pDto.Note,
                        LoggedByMemberId = pDto.LoggedByMemberId,
                        CreatedAt = now,
                        UpdatedAt = now,
                        IsDeleted = false,
                    });
                }
            }
        }

        foreach (var item in existingItems.Values)
        {
            if (!incomingItemIds.Contains(item.Id) && !item.IsDeleted)
            {
                item.IsDeleted = true;
                item.UpdatedAt = now;
            }
        }

        foreach (var purchase in existingPurchases.Values)
        {
            if (!incomingPurchaseIds.Contains(purchase.Id) && !purchase.IsDeleted)
            {
                purchase.IsDeleted = true;
                purchase.UpdatedAt = now;
            }
        }

        // 4. Sync TripBatches -> TripPlans
        var existingPlans = await _db.Plans
            .IgnoreQueryFilters()
            .Where(p => p.HouseholdId == householdId)
            .ToDictionaryAsync(p => p.Id);

        var incomingPlanIds = new HashSet<string>();
        foreach (var batchDto in request.TripBatches ?? new())
        {
            if (string.IsNullOrWhiteSpace(batchDto.Id)) continue;
            incomingPlanIds.Add(batchDto.Id);

            var targetDate = DateOnly.TryParse(batchDto.TargetDate, out var td)
                ? td
                : DateOnly.FromDateTime(DateTime.UtcNow);

            if (existingPlans.TryGetValue(batchDto.Id, out var plan))
            {
                plan.Name = batchDto.Name;
                plan.Store = batchDto.Store;
                plan.TargetDate = targetDate;
                plan.SelectedItemIds = batchDto.ItemIds ?? new();
                plan.Completed = false;
                plan.IsDeleted = false;
                plan.UpdatedAt = now;
            }
            else
            {
                _db.Plans.Add(new TripPlan
                {
                    Id = batchDto.Id,
                    HouseholdId = householdId,
                    Name = batchDto.Name,
                    Store = batchDto.Store,
                    TargetDate = targetDate,
                    SelectedItemIds = batchDto.ItemIds ?? new(),
                    Completed = false,
                    CreatedAt = DateTimeOffset.TryParse(batchDto.CreatedAt, out var pAt) ? pAt.ToUniversalTime() : now,
                    UpdatedAt = now,
                    IsDeleted = false,
                });
            }
        }

        foreach (var plan in existingPlans.Values)
        {
            if (!incomingPlanIds.Contains(plan.Id) && !plan.IsDeleted)
            {
                plan.IsDeleted = true;
                plan.UpdatedAt = now;
            }
        }

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            // Two writes raced on the same revision. Return the winning copy.
            _db.ChangeTracker.Clear();
            var current = await BuildStateAsync(householdId);
            if (current == null)
            {
                return Conflict(new { error = "Household state changed. Reload and try again." });
            }

            return Conflict(current);
        }

        return await GetState();
    }

    private static StateItemDto MapItemToDto(Item item)
    {
        JsonElement? profile = null;
        if (!string.IsNullOrWhiteSpace(item.ProductProfileJson))
        {
            try
            {
                using var doc = JsonDocument.Parse(item.ProductProfileJson);
                profile = doc.RootElement.Clone();
            }
            catch
            {
                profile = null;
            }
        }

        return new StateItemDto(
            Id: item.Id,
            Name: item.Name,
            Category: item.Category,
            Aisle: item.Aisle,
            Unit: item.Unit,
            StandardPackUnits: item.StandardPackUnits,
            BaselineDays: item.BaselineDays,
            CustomCycleDays: item.CustomCycleDays,
            ScalesWithHousehold: item.ScalesWithHousehold,
            IsOneTime: item.IsOneTime,
            Completed: item.Completed,
            IsPaused: item.IsPaused,
            SnoozedUntil: item.SnoozedUntil,
            Purchases: item.Purchases
                .OrderBy(p => p.Date)
                .Select(p => new StatePurchaseDto(
                    Id: p.Id,
                    Date: p.Date.ToString("yyyy-MM-dd"),
                    Quantity: p.Quantity,
                    Unit: p.Unit,
                    Price: p.Price == 0 ? null : p.Price,
                    Store: p.Store,
                    IsOutlier: p.IsOutlier,
                    Note: p.Note,
                    LoggedByMemberId: p.LoggedByMemberId
                ))
                .ToList(),
            LastPrice: item.LastPrice,
            PreferredStore: item.PreferredStore,
            AssignedToMemberId: item.AssignedToMemberId,
            Notes: item.Notes,
            ProductProfile: profile,
            CreatedAt: item.CreatedAt.ToString("O"),
            UpdatedAt: item.UpdatedAt.ToString("O")
        );
    }
}
