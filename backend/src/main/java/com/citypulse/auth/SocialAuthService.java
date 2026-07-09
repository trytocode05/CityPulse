package com.citypulse.auth;

import com.citypulse.common.ApiException;
import com.citypulse.users.AuthProvider;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class SocialAuthService {
  private final RestClient restClient;

  public SocialAuthService(RestClient.Builder restClientBuilder) {
    this.restClient = restClientBuilder.build();
  }

  public SocialProfile fetchProfile(String providerValue, String accessToken) {
    AuthProvider provider = parseProvider(providerValue);
    if (!StringUtils.hasText(accessToken)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Missing social access token");
    }

    return switch (provider) {
      case GOOGLE -> fetchGoogleProfile(accessToken.trim());
      case FACEBOOK -> fetchFacebookProfile(accessToken.trim());
    };
  }

  private AuthProvider parseProvider(String providerValue) {
    try {
      return AuthProvider.valueOf(providerValue.trim().toUpperCase());
    } catch (RuntimeException error) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported social login provider");
    }
  }

  private SocialProfile fetchGoogleProfile(String accessToken) {
    JsonNode payload = getJson(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        accessToken);

    String subject = text(payload, "sub");
    String email = text(payload, "email");
    String fullName = text(payload, "name");
    String avatarUrl = text(payload, "picture");
    boolean emailVerified = payload.path("email_verified").asBoolean(false);

    if (!StringUtils.hasText(subject) || !StringUtils.hasText(email) || !StringUtils.hasText(fullName)) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Google account information is incomplete");
    }

    return new SocialProfile(AuthProvider.GOOGLE, subject, email, fullName, avatarUrl, emailVerified);
  }

  private SocialProfile fetchFacebookProfile(String accessToken) {
    JsonNode payload = getJson(
        "https://graph.facebook.com/me?fields=id,name,email,picture.type(large){url}",
        accessToken);

    String subject = text(payload, "id");
    String email = text(payload, "email");
    String fullName = text(payload, "name");
    String avatarUrl = payload.path("picture").path("data").path("url").asText(null);

    if (!StringUtils.hasText(subject) || !StringUtils.hasText(email) || !StringUtils.hasText(fullName)) {
      throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          "Facebook account must share email access before it can sign in");
    }

    return new SocialProfile(AuthProvider.FACEBOOK, subject, email, fullName, avatarUrl, true);
  }

  private JsonNode getJson(String url, String accessToken) {
    try {
      JsonNode payload = restClient.get()
          .uri(url)
          .header("Authorization", "Bearer " + accessToken)
          .retrieve()
          .body(JsonNode.class);
      if (payload == null) {
        throw new ApiException(HttpStatus.UNAUTHORIZED, "Unable to read social account profile");
      }
      return payload;
    } catch (RestClientException error) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Social login token is invalid or expired", error);
    }
  }

  private String text(JsonNode node, String fieldName) {
    String value = node.path(fieldName).asText("");
    return StringUtils.hasText(value) ? value.trim() : null;
  }
}
