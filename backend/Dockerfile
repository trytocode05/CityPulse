# Build stage
FROM maven:3.9.9-eclipse-temurin-21 AS builder
WORKDIR /app

COPY pom.xml .
RUN mvn -B -q dependency:go-offline

COPY src ./src
RUN mvn -B package -DskipTests

# Runtime stage
FROM eclipse-temurin:21-jre-jammy
WORKDIR /app

RUN groupadd -r citypulse && useradd -r -g citypulse citypulse \
    && mkdir -p /app/uploads \
    && chown -R citypulse:citypulse /app

COPY --from=builder --chown=citypulse:citypulse /app/target/citypulse-backend-*.jar /app/app.jar

USER citypulse

ENV SERVER_PORT=8080 \
    MEDIA_UPLOAD_DIR=/app/uploads

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS http://localhost:8080/actuator/health || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
