FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY backend/server/pom.xml ./pom.xml
COPY backend/server/src ./src
# Build after integration verification; tests require a separate isolated MySQL environment.
RUN mvn -B -DskipTests package && cp target/server-0.1.0-SNAPSHOT.jar /app.jar

FROM eclipse-temurin:21-jre-jammy AS runtime
WORKDIR /app
RUN groupadd --gid 10001 blog && useradd --uid 10001 --gid blog --no-create-home blog
COPY --from=build --chown=10001:10001 /app.jar ./app.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
