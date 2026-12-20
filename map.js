/*Loads the map at the centre point of the UK, with a clear view of the whole country.
If device doesn't support Geolocation, display message - Google Maps API Documentation*/

function initialize() {
		if(navigator.geolocation){        
        var mapDiv = document.getElementById('map_canvas');
        var mapOptions = {
          center: new google.maps.LatLng(54.00366, -2.547855),
          zoom: 5,
          mapTypeId: google.maps.MapTypeId.TERRAIN,
          mapTypeControl:false,
          navigationControlOptions:{style:google.maps.NavigationControlStyle.SMALL}
        };
     
        map = new google.maps.Map(mapDiv, mapOptions);

        // Start of Custom controls
        var startControlDiv = document.createElement('div');
        var startControl = new startControls(startControlDiv, map);
       
		  var pauseDiv = document.createElement('div');
        var pauseControl = new pauseControls(pauseDiv, map);      
        
        var saveDiv = document.createElement('div');
        var saveControl = new save(saveDiv, map); 
       
		  var locDiv = document.createElement('div');
        var locControl = new loc(locDiv, map);
        
        var resetDiv = document.createElement('div');
        var resetControl = new reset(resetDiv, map);
        
        var homeDiv = document.createElement('div');
        var homeControl = new home(homeDiv, map);

        startControlDiv.index = 1;
		  pauseDiv.index = 2;
        locDiv.index = 3;
		  resetDiv.index = 4;
        
        map.controls[google.maps.ControlPosition.TOP_RIGHT].push(locDiv);
        map.controls[google.maps.ControlPosition.TOP_RIGHT].push(resetDiv);
        map.controls[google.maps.ControlPosition.TOP_LEFT].push(homeDiv);
		  map.controls[google.maps.ControlPosition.BOTTOM_CENTER].push(startControlDiv);
		  map.controls[google.maps.ControlPosition.BOTTOM_CENTER].push(pauseDiv);
		  map.controls[google.maps.ControlPosition.BOTTOM_CENTER].push(saveDiv)
	  	  // End of Custom Controls
		 
		 //Call functions
		 
		  
        }
        else {
          showError(error);
        }
      }

/*Load XML file with the co-coordinate's for 
Constitutional Hill, Aberstwyth  and drop a pin as a test*/  

function pintest(){
			var consti = new google.maps.LatLng(52.422251,-4.084098);
			var marker = new google.maps.Marker({
     	   position: consti,
     	 	map: map,
	  	   title:"Contsti Test"
			});	
}
var markersArray = [];
function pintest2(){
				
			if (window.XMLHttpRequest)
  {// code for IE7+, Firefox, Chrome, Opera, Safari
  xmlhttp=new XMLHttpRequest();
  }
else
  {// code for IE6, IE5
  xmlhttp=new ActiveXObject("Microsoft.XMLHTTP");
  }
xmlhttp.open("GET","http://localhost:8080/rambling/xml/note.xml",false);
xmlhttp.send();
xmlDoc=xmlhttp.responseXML;
           
	
	
			
}

/*Display users error message if permission denied, position unavilable or timed out
  - from W3Schools website: */
function showError(error)
  {
  switch(error.code) 
    {
    case error.PERMISSION_DENIED:
      x.innerHTML="User denied the request for Geolocation."
      break;
    case error.POSITION_UNAVAILABLE:
      x.innerHTML="Location information is unavailable."
      break;
    case error.TIMEOUT:
      x.innerHTML="The request to get user location timed out."
      break;
    case error.UNKNOWN_ERROR:
      x.innerHTML="An unknown error occurred."
      break;
    }
  }
  
 