using System.Net;
using System.Net.Http.Json;
using HootApi.Dtos;
using HootApi.Tests.Helpers;
using Xunit;

namespace HootApi.Tests.Controllers;

public class StateAndMembersTests : IClassFixture<HootTestFactory>
{
    private readonly HttpClient _client;

    public StateAndMembersTests(HootTestFactory factory)
    {
        _client = factory.CreateClient();
    }

    private static HttpRequestMessage CreateRequest(HttpMethod method, string uri, Guid householdId, object? body = null)
    {
        var request = new HttpRequestMessage(method, uri);
        request.Headers.Add("X-Household-Id", householdId.ToString());
        if (body != null)
        {
            request.Content = JsonContent.Create(body);
        }
        return request;
    }

    [Fact]
    public async Task CreateAndListHouseholds_WorksWithoutHeader()
    {
        var createRes = await _client.PostAsJsonAsync("/api/households", new CreateHouseholdRequest(
            Name: "Lakehouse Pantry",
            Members: new List<StateMemberDto>
            {
                new("m-1", "Alex", "adult", null, "sage", null),
                new("m-2", "Sam", "child", null, "amber", "No peanuts")
            }
        ));

        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<HouseholdSummaryDto>();
        Assert.NotNull(created);
        Assert.Equal("Lakehouse Pantry", created.Name);
        Assert.Equal(2, created.MemberCount);

        var listRes = await _client.GetAsync("/api/households");
        Assert.Equal(HttpStatusCode.OK, listRes.StatusCode);
        var list = await listRes.Content.ReadFromJsonAsync<List<HouseholdSummaryDto>>();
        Assert.NotNull(list);
        Assert.Contains(list, h => h.Id == created.Id && h.Name == "Lakehouse Pantry");
    }

    [Fact]
    public async Task MemberCrud_WorksForActiveHousehold()
    {
        var householdId = Guid.NewGuid();

        using var addReq = CreateRequest(HttpMethod.Post, "/api/households/current/members", householdId,
            new UpsertMemberRequest(null, "Jordan", "adult", null, "slate", "Gluten free"));
        var addRes = await _client.SendAsync(addReq);
        Assert.Equal(HttpStatusCode.OK, addRes.StatusCode);
        var added = await addRes.Content.ReadFromJsonAsync<StateMemberDto>();
        Assert.NotNull(added);
        Assert.Equal("Jordan", added.Name);

        using var putReq = CreateRequest(HttpMethod.Put, $"/api/households/current/members/{added.Id}", householdId,
            new UpsertMemberRequest(added.Id, "Jordan Updated", "adult", null, "clay", "Dairy free"));
        var putRes = await _client.SendAsync(putReq);
        Assert.Equal(HttpStatusCode.OK, putRes.StatusCode);

        using var delReq = CreateRequest(HttpMethod.Delete, $"/api/households/current/members/{added.Id}", householdId);
        var delRes = await _client.SendAsync(delReq);
        Assert.Equal(HttpStatusCode.NoContent, delRes.StatusCode);

        using var getReq = CreateRequest(HttpMethod.Get, "/api/households/current/members", householdId);
        var getRes = await _client.SendAsync(getReq);
        var members = await getRes.Content.ReadFromJsonAsync<List<StateMemberDto>>();
        Assert.NotNull(members);
        Assert.Empty(members);
    }

    [Fact]
    public async Task PutAndGetState_RoundTripsFullRedesignState()
    {
        var householdId = Guid.NewGuid();
        var payload = new HootStateDto(
            Version: 1,
            LastUpdated: DateTimeOffset.UtcNow.ToString("O"),
            Household: new StateHouseholdConfigDto(
                Name: "Main House",
                Members: new List<StateMemberDto>
                {
                    new("mem-1", "Taylor", "adult", null, "sage", null),
                    new("mem-2", "Jamie", "child", null, "amber", "No tree nuts")
                },
                ActiveMemberId: "mem-1",
                Adults: 1,
                Children: 1,
                LeadTimeBufferDays: 2,
                RestrictedAllergens: new List<string> { "Tree nuts" },
                AdvancedMode: true,
                RecencyWeight: 0.8,
                SeasonalityEnabled: true,
                ConfidenceStrictness: "strict",
                AisleOrder: new List<string> { "Produce", "Dairy" },
                DietaryPreferences: new List<string> { "Vegetarian" }
            ),
            Items: new List<StateItemDto>
            {
                new(
                    Id: "item-oat",
                    Name: "Oat Milk",
                    Category: "Dairy",
                    Aisle: "Dairy",
                    Unit: "carton",
                    StandardPackUnits: 1,
                    BaselineDays: 7,
                    CustomCycleDays: 6,
                    ScalesWithHousehold: true,
                    IsOneTime: false,
                    Completed: false,
                    IsPaused: false,
                    SnoozedUntil: null,
                    Purchases: new List<StatePurchaseDto>
                    {
                        new("pur-1", "2026-12-01", 2, "carton", 7.98m, "Trader Joe's", false, "Barista blend")
                    },
                    LastPrice: 3.99m,
                    PreferredStore: "Trader Joe's",
                    AssignedToMemberId: "mem-1",
                    Notes: "Unsweetened"
                )
            },
            TripBatches: new List<StateTripBatchDto>
            {
                new("batch-1", "Weekend Run", "2026-12-12", "Trader Joe's", new List<string> { "item-oat" }, "2026-12-08T12:00:00Z")
            }
        );

        using var putReq = CreateRequest(HttpMethod.Put, "/api/state", householdId, payload);
        var putRes = await _client.SendAsync(putReq);
        Assert.Equal(HttpStatusCode.OK, putRes.StatusCode);

        using var getReq = CreateRequest(HttpMethod.Get, "/api/state", householdId);
        var getRes = await _client.SendAsync(getReq);
        Assert.Equal(HttpStatusCode.OK, getRes.StatusCode);
        var roundTripped = await getRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(roundTripped);
        Assert.Equal("Main House", roundTripped.Household.Name);
        Assert.Equal(2, roundTripped.Household.Members.Count);
        Assert.Equal("mem-1", roundTripped.Household.ActiveMemberId);
        Assert.Single(roundTripped.Items);
        Assert.Equal("Oat Milk", roundTripped.Items[0].Name);
        Assert.Single(roundTripped.Items[0].Purchases);
        Assert.Single(roundTripped.TripBatches);
    }

    private static HootStateDto MinimalState(string name, int revision = 0) =>
        new(
            Version: 1,
            LastUpdated: DateTimeOffset.UtcNow.ToString("O"),
            Household: new StateHouseholdConfigDto(
                Name: name,
                Members: new List<StateMemberDto>(),
                ActiveMemberId: null,
                Adults: 1,
                Children: 0,
                LeadTimeBufferDays: 1,
                RestrictedAllergens: new List<string>(),
                AdvancedMode: false,
                RecencyWeight: 0.7,
                SeasonalityEnabled: false,
                ConfidenceStrictness: "balanced",
                AisleOrder: new List<string>(),
                DietaryPreferences: new List<string>()
            ),
            Items: new List<StateItemDto>(),
            TripBatches: new List<StateTripBatchDto>(),
            Revision: revision
        );

    [Fact]
    public async Task PutState_WithStaleRevision_ReturnsConflictAndKeepsStoredState()
    {
        var householdId = Guid.NewGuid();

        using var firstReq = CreateRequest(HttpMethod.Put, "/api/state", householdId, MinimalState("First copy"));
        var firstRes = await _client.SendAsync(firstReq);
        Assert.Equal(HttpStatusCode.OK, firstRes.StatusCode);
        var first = await firstRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(first);
        Assert.Equal(1, first.Revision);

        using var staleReq = CreateRequest(HttpMethod.Put, "/api/state", householdId, MinimalState("Stale copy"));
        var staleRes = await _client.SendAsync(staleReq);
        Assert.Equal(HttpStatusCode.Conflict, staleRes.StatusCode);
        var current = await staleRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(current);
        Assert.Equal("First copy", current.Household.Name);
        Assert.Equal(1, current.Revision);

        using var getReq = CreateRequest(HttpMethod.Get, "/api/state", householdId);
        var getRes = await _client.SendAsync(getReq);
        Assert.Equal(HttpStatusCode.OK, getRes.StatusCode);
        var stored = await getRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(stored);
        Assert.Equal("First copy", stored.Household.Name);
        Assert.Equal(1, stored.Revision);
    }

    [Fact]
    public async Task PutState_WithCurrentRevision_IncrementsRevision()
    {
        var householdId = Guid.NewGuid();

        using var firstReq = CreateRequest(HttpMethod.Put, "/api/state", householdId, MinimalState("First copy"));
        var firstRes = await _client.SendAsync(firstReq);
        Assert.Equal(HttpStatusCode.OK, firstRes.StatusCode);
        var first = await firstRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(first);

        using var nextReq = CreateRequest(HttpMethod.Put, "/api/state", householdId, MinimalState("Second copy", first.Revision));
        var nextRes = await _client.SendAsync(nextReq);
        Assert.Equal(HttpStatusCode.OK, nextRes.StatusCode);
        var next = await nextRes.Content.ReadFromJsonAsync<HootStateDto>();
        Assert.NotNull(next);
        Assert.Equal("Second copy", next.Household.Name);
        Assert.Equal(2, next.Revision);
    }
}
