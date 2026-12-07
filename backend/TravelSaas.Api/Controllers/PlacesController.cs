using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace TravelSaas.Api.Controllers;

[AllowAnonymous]
[ApiController]
[Route("api/public/places")]
public class PlacesController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;
    private static readonly ConcurrentDictionary<string, (DateTime WindowStart, int Count)> _rateLimits = new();

    public PlacesController(IHttpClientFactory httpClientFactory, IConfiguration config)
    {
        _httpClientFactory = httpClientFactory;
        _config = config;
    }

    public record PlaceSuggestionDto(
        string PlaceId,
        string PlaceName,
        string FormattedAddress,
        double? Latitude,
        double? Longitude
    );

    private bool CheckRateLimit()
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var now = DateTime.UtcNow;
        var entry = _rateLimits.AddOrUpdate(
            ip,
            _ => (now, 1),
            (_, existing) => (now - existing.WindowStart).TotalMinutes >= 1
                ? (now, 1)
                : (existing.WindowStart, existing.Count + 1)
        );
        return entry.Count <= 60;
    }

    [HttpGet("status")]
    public ActionResult GetProviderStatus()
    {
        var configuredProvider = _config["Places:Provider"] ?? "Google";
        var apiKey = _config["Places:ApiKey"];
        var activeProvider = !string.IsNullOrWhiteSpace(apiKey) ? configuredProvider : "OpenStreetMap";
        return Ok(new
        {
            configured = true,
            provider = activeProvider,
            message = $"{activeProvider} live location autocomplete is active."
        });
    }

    [HttpGet("autocomplete")]
    public async Task<ActionResult> Autocomplete([FromQuery] string q)
    {
        if (!CheckRateLimit())
        {
            return StatusCode(429, new { message = "Too many location requests. Please wait a moment." });
        }

        var configuredProvider = _config["Places:Provider"] ?? "Google";
        var apiKey = _config["Places:ApiKey"];
        var activeProvider = !string.IsNullOrWhiteSpace(apiKey) ? configuredProvider : "OpenStreetMap";

        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2)
        {
            return Ok(new { configured = true, provider = activeProvider, suggestions = Array.Empty<PlaceSuggestionDto>() });
        }

        var query = Uri.EscapeDataString(q.Trim());
        var client = _httpClientFactory.CreateClient();
        var suggestions = new List<PlaceSuggestionDto>();

        try
        {
            if (activeProvider.Equals("OpenStreetMap", StringComparison.OrdinalIgnoreCase))
            {
                var url = $"https://nominatim.openstreetmap.org/search?format=jsonv2&q={query}&addressdetails=1&limit=6";
                using var reqMsg = new HttpRequestMessage(HttpMethod.Get, url);
                reqMsg.Headers.TryAddWithoutValidation("User-Agent", "V4Journey-TravelSaas/1.0 (https://v4journey.com)");
                reqMsg.Headers.TryAddWithoutValidation("Accept-Language", "en");
                using var resp = await client.SendAsync(reqMsg);
                if (!resp.IsSuccessStatusCode)
                {
                    return StatusCode(502, new { message = "Upstream OpenStreetMap Nominatim request failed." });
                }

                var json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                foreach (var item in doc.RootElement.EnumerateArray())
                {
                    var placeId = item.TryGetProperty("place_id", out var pid) ? pid.ToString() : Guid.NewGuid().ToString("N");
                    var displayName = item.TryGetProperty("display_name", out var dn) ? (dn.GetString() ?? "") : "";
                    var name = item.TryGetProperty("name", out var nm) && !string.IsNullOrWhiteSpace(nm.GetString())
                        ? nm.GetString()!
                        : (displayName.Split(',')[0].Trim());
                    double? lat = item.TryGetProperty("lat", out var latEl) && double.TryParse(latEl.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLat)
                        ? parsedLat
                        : null;
                    double? lon = item.TryGetProperty("lon", out var lonEl) && double.TryParse(lonEl.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLon)
                        ? parsedLon
                        : null;
                    suggestions.Add(new PlaceSuggestionDto(placeId, name, displayName, lat, lon));
                }
            }
            else if (activeProvider.Equals("Mapbox", StringComparison.OrdinalIgnoreCase))
            {
                var url = $"https://api.mapbox.com/geocoding/v5/mapbox.places/{query}.json?access_token={Uri.EscapeDataString(apiKey!)}&autocomplete=true&limit=6";
                using var resp = await client.GetAsync(url);
                if (!resp.IsSuccessStatusCode)
                {
                    return StatusCode(502, new { message = "Upstream Mapbox geocoding request failed." });
                }

                var json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("features", out var features))
                {
                    foreach (var f in features.EnumerateArray())
                    {
                        var id = f.GetProperty("id").GetString() ?? "";
                        var name = f.TryGetProperty("text", out var t) ? (t.GetString() ?? "") : "";
                        var addr = f.TryGetProperty("place_name", out var pn) ? (pn.GetString() ?? name) : name;
                        double? lat = null;
                        double? lng = null;
                        if (f.TryGetProperty("center", out var center) && center.GetArrayLength() >= 2)
                        {
                            lng = center[0].GetDouble();
                            lat = center[1].GetDouble();
                        }
                        suggestions.Add(new PlaceSuggestionDto(id, name, addr, lat, lng));
                    }
                }
            }
            else
            {
                var url = $"https://maps.googleapis.com/maps/api/place/autocomplete/json?input={query}&key={Uri.EscapeDataString(apiKey!)}";
                using var resp = await client.GetAsync(url);
                if (!resp.IsSuccessStatusCode)
                {
                    return StatusCode(502, new { message = "Upstream Google Places request failed." });
                }

                var json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("predictions", out var preds))
                {
                    foreach (var p in preds.EnumerateArray().Take(6))
                    {
                        var id = p.GetProperty("place_id").GetString() ?? "";
                        var desc = p.GetProperty("description").GetString() ?? "";
                        var mainText = p.TryGetProperty("structured_formatting", out var sf) && sf.TryGetProperty("main_text", out var mt)
                            ? (mt.GetString() ?? desc)
                            : desc;
                        suggestions.Add(new PlaceSuggestionDto(id, mainText, desc, null, null));
                    }
                }
            }

            return Ok(new { configured = true, provider = activeProvider, suggestions });
        }
        catch (Exception)
        {
            return StatusCode(502, new { message = "Unable to reach location provider." });
        }
    }

    [HttpGet("details")]
    public async Task<ActionResult> GetPlaceDetails([FromQuery] string placeId)
    {
        if (string.IsNullOrWhiteSpace(placeId))
        {
            return BadRequest(new { message = "placeId is required." });
        }

        var provider = _config["Places:Provider"] ?? "Google";
        var apiKey = _config["Places:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey) || provider.Equals("Mapbox", StringComparison.OrdinalIgnoreCase))
        {
            return Ok(new { configured = true, placeId });
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            var url = $"https://maps.googleapis.com/maps/api/place/details/json?place_id={Uri.EscapeDataString(placeId)}&fields=place_id,name,formatted_address,geometry&key={Uri.EscapeDataString(apiKey)}";
            using var resp = await client.GetAsync(url);
            if (!resp.IsSuccessStatusCode)
            {
                return StatusCode(502, new { message = "Upstream place details request failed." });
            }

            var json = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("result", out var r))
            {
                return NotFound(new { message = "Place details not found." });
            }

            var name = r.TryGetProperty("name", out var n) ? n.GetString() : "";
            var addr = r.TryGetProperty("formatted_address", out var a) ? a.GetString() : "";
            double? lat = null;
            double? lng = null;
            if (r.TryGetProperty("geometry", out var g) && g.TryGetProperty("location", out var loc))
            {
                lat = loc.GetProperty("lat").GetDouble();
                lng = loc.GetProperty("lng").GetDouble();
            }

            return Ok(new { configured = true, place = new PlaceSuggestionDto(placeId, name ?? "", addr ?? "", lat, lng) });
        }
        catch (Exception)
        {
            return StatusCode(502, new { message = "Unable to resolve place details." });
        }
    }
}
