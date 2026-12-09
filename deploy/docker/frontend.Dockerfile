# Static night street only. No legacy Next.js sources, dependencies or credentials.
FROM nginx:1.28.0-alpine
RUN rm -rf /usr/share/nginx/html/*
COPY ui/index.html ui/style.css ui/*.js /usr/share/nginx/html/
COPY ui/assets/ /usr/share/nginx/html/assets/
COPY ui/vendor/ /usr/share/nginx/html/vendor/
COPY deploy/nginx/frontend.conf /etc/nginx/frontend.conf
USER nginx
EXPOSE 3000
ENTRYPOINT ["nginx", "-c", "/etc/nginx/frontend.conf"]
CMD ["-g", "daemon off;"]
